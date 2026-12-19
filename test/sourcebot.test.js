const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createRequire} = require('node:module');
const {REST} = require('@discordjs/rest');
const {AuditLogEvent, Collection, GuildAuditLogsEntry, MessageType} = require('discord.js');
const cron = require('node-cron');

// Run the actual loaders without reading a production token or database.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sourcebot-'));
const load = createRequire(path.join(root, 'index.js'));
const config = {
    clientId: '123', token: 'test', chatGPTApiKey: 'test',
    recruitRoleId: 'recruit', timeoutRoleId: 'timeout', recruitmentAdminChannel: 'admin',
    roleNotificationConfirmationChannel: 'confirmation', newDiscordMemberChannelId: 'welcome',
    threadedChannels: ['feedback'], musicBotId: 'music'
};
for (const name of ['client.js', 'index.js', 'deploy-commands.js', 'commands', 'buttons', 'events', 'modules', 'models']) {
    fs.cpSync(path.join(__dirname, '..', name), path.join(root, name), {recursive: true});
}
fs.symlinkSync(path.resolve(__dirname, '../node_modules'), path.join(root, 'node_modules'), 'junction');
fs.writeFileSync(path.join(root, 'config.json'), JSON.stringify(config));
fs.mkdirSync(path.join(root, 'config'));
fs.writeFileSync(path.join(root, 'config/config.json'), JSON.stringify({
    [process.env.NODE_ENV || 'development']: {dialect: 'sqlite', storage: ':memory:', logging: false}
}));

const client = load('./client');
const {Recruit, RoleNotification, VC, VCGenerator} = load('./models');
const ai = load('./modules/AIReply');
ai.generateJoinMessage = async name => 'Hello ' + name;
ai.generateRecruitWelcome = async () => 'Welcome recruit';
ai.generateMemberWelcome = async () => 'Welcome member';
const audit = load('./events/guildAuditLogEntryCreate');
const messages = load('./events/messageCreate');
const {sendRecruitNotifications} = load('./modules/scheduler');

before(async () => {
    const migrations = path.resolve(__dirname, '../migrations');
    for (const file of fs.readdirSync(migrations).sort()) {
        await require(path.join(migrations, file)).up(Recruit.sequelize.getQueryInterface(), require('sequelize'));
    }
});
after(async () => {
    await Recruit.sequelize.close();
    client.destroy();
    fs.rmSync(root, {recursive: true, force: true});
});

test('startup and deployment agree on active features and use only standard intents', async t => {
    const commands = ['contributions', 'costs', 'recruits', 'role-notification', 'seed', 'vc'];
    const login = t.mock.method(client, 'login', async () => {});
    const schedule = t.mock.method(cron, 'schedule', () => {});
    const put = t.mock.method(REST.prototype, 'put', async () => {});
    load('./index');
    load('./deploy-commands');
    assert.equal(login.mock.callCount(), 1);
    assert.equal(client.options.intents.bitfield, 1 | 4 | 128 | 512);
    assert.deepEqual([...client.commands.keys()].sort(), commands);
    assert.deepEqual(put.mock.calls[0].arguments[1].body.map(c => c.name).sort(), commands);
    assert.equal(client.buttons.size, 7);
    assert.ok([...client.buttons.keys()].every(id => id.startsWith('seed-')));
    assert.equal(client.listenerCount('guildMemberAdd'), 0);
    assert.equal(client.listenerCount('guildMemberUpdate'), 0);
    assert.equal(client.listenerCount('guildAuditLogEntryCreate'), 1);
    client.user = {tag: 'test'};
    client.emit('ready', client);
    assert.deepEqual(schedule.mock.calls.map(c => c.arguments[0]), ['0 * * * *', '*/15 * * * *']);
    const reply = t.mock.fn();
    await load('./events/interactionCreate').execute({
        client, isButton: () => true, customId: 'event-signup-accept', isAutocomplete: () => false, reply
    });
    assert.equal(reply.mock.calls[0].arguments[0].ephemeral, true);
});

function fixture(...roleIds) {
    const sent = {};
    const guild = {
        client, id: 'guild', iconURL: () => 'https://example.com/icon.png', systemChannelId: 'joins',
        roles: {cache: new Map([['recruit', {id: 'recruit'}]])},
        channels: {fetch: async id => ({send: async data => { sent[id] = data; }})},
    };
    const member = {
        guild, id: '42', displayName: 'Player', toString: () => '<@42>',
        roles: {
            cache: new Map(roleIds.map(id => [id, {id, name: id, toString: () => '<@&' + id + '>'}])),
            remove: async role => { sent.removed = role; }
        },
        send: async data => { sent.dm = data; },
        timeout: async duration => { sent.timeout = duration; }
    };
    guild.members = {fetch: async options => {
        assert.deepEqual(options, {user: member.id, force: true});
        return member;
    }};
    const change = (key, ...ids) => audit.execute(new GuildAuditLogsEntry(guild, {
        id: '1400000000000000000', target_id: member.id, action_type: AuditLogEvent.MemberRoleUpdate,
        changes: [{key, new_value: ids.map(id => ({id}))}]
    }), guild);
    return {guild, member, sent, change};
}

test('system joins welcome the author without message content and feedback still starts threads', async () => {
    const {guild, sent} = fixture();
    const author = {username: 'Player', toString: () => '<@42>'};
    await messages.execute({guild, author, type: MessageType.UserJoin, channelId: 'joins'});
    assert.equal(sent.welcome.content, '<@42>');
    assert.equal(sent.welcome.embeds[0].description, 'Hello Player');
    let thread;
    await messages.execute({guild, author, channelId: 'feedback', startThread: data => { thread = data; }});
    assert.equal(thread.name, "Player's feedback discussion");
});

test('audit changes track recruits, send DMs and announcements, and ignore role removals for timeouts', async () => {
    await RoleNotification.create({role: 'recruit', message: '{"content":"Hi"}', channel: 'announcements'});
    const {change, sent} = fixture('recruit', 'timeout');
    await change('$add', 'recruit', 'timeout');
    const recruit = await Recruit.findOne({where: {discordId: '42'}});
    assert.equal(recruit.guildId, 'guild');
    assert.equal(recruit.periodEnd.getMonth(), (recruit.periodStart.getMonth() + 1) % 12);
    assert.deepEqual(sent.dm, {content: 'Hi'});
    assert.match(sent.confirmation.embeds[0].title, /Successfully/);
    assert.match(sent.announcements.embeds[0].description, /Welcome recruit/);
    assert.equal(sent.removed, 'timeout');
    assert.equal(sent.timeout, 300000);
    delete sent.timeout;
    await change('$remove', 'timeout', 'recruit');
    assert.equal(sent.timeout, undefined);
    assert.equal(await Recruit.count(), 0);
});

test('ignored and stale audit entries cannot trigger moderation or notifications', async () => {
    const {change, guild, sent} = fixture();
    await change('$add', 'timeout', 'recruit');
    guild.members.fetch = async () => assert.fail('Unexpected member fetch');
    await change('$add', 'unrelated');
    await audit.execute({action: AuditLogEvent.MemberUpdate}, guild);
    assert.deepEqual(sent, {});
    assert.equal(await Recruit.count(), 0);
});

test('recruit expiry checks current roles, sends once and drops stale records', async () => {
    const {guild, member, sent} = fixture('recruit');
    const bot = {guilds: {fetch: async () => guild}};
    const recruit = await Recruit.create({guildId: guild.id, discordId: member.id, periodEnd: new Date(0)});
    guild.roles.cache.clear();
    await sendRecruitNotifications(bot);
    assert.equal(sent.admin, undefined);
    assert.equal(await Recruit.count(), 1);
    guild.roles.cache.set('recruit', {id: 'recruit'});
    await sendRecruitNotifications(bot);
    assert.match(sent.admin.embeds[0].data.description, /<@42>/);
    delete sent.admin;
    await sendRecruitNotifications(bot);
    assert.equal(sent.admin, undefined);
    await recruit.reload();
    assert.equal(recruit.notificationSent, true);
    await recruit.update({notificationSent: false});
    member.roles.cache.clear();
    await sendRecruitNotifications(bot);
    assert.equal(sent.admin, undefined);
    assert.equal(await Recruit.count(), 0);
});

test('voice channel generation and cleanup work with uncached members', async () => {
    const voice = load('./events/voiceStateUpdate');
    await VCGenerator.create({id: 'generator', parentId: 'parent'});
    let moved, deleted = false;
    const channel = {id: 'vc', delete: async () => { deleted = true; }};
    const guild = {
        channels: {create: async () => channel},
        members: {fetch: async id => ({id, displayName: 'Player', voice: {setChannel: vc => { moved = vc; }}})},
        voiceStates: {cache: new Collection([['42', {channelId: 'vc'}]])}
    };
    await voice.execute({channelId: null}, {guild, id: '42', channelId: 'generator'});
    assert.equal(moved, channel);
    assert.equal((await VC.findByPk('vc')).owner, '42');
    const old = {guild, channel, channelId: 'vc'};
    await voice.execute(old, {channelId: null});
    assert.equal(deleted, false);
    guild.voiceStates.cache.clear();
    await voice.execute(old, {channelId: null});
    assert.equal(deleted, true);
});
