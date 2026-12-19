const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createRequire} = require('node:module');
const {Events, REST, MessageFlags, PermissionsBitField} = require('discord.js');
const {AuditLogEvent, Collection, GuildAuditLogsEntry, MessageType} = require('discord.js');
const cron = require('node-cron');

// Run the actual loaders without reading a production token or database.
process.env.NODE_ENV = 'test';
delete process.env.DISCORD_TOKEN;
delete process.env.OPENAI_API_KEY;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sourcebot-'));
const load = createRequire(path.join(root, 'index.js'));
const config = {
    clientId: '100000000000000001', guildId: '100000000000000002', adminRoleId: '100000000000000003',
    patreonUrl: 'https://www.patreon.com/test',
    recruitRoleId: '100000000000000004', timeoutRoleId: '100000000000000005', recruitmentAdminChannel: '100000000000000006',
    roleNotificationConfirmationChannel: '100000000000000007', newDiscordMemberChannelId: '100000000000000008',
    threadedChannels: ['100000000000000009'], musicBotId: '100000000000000010'
};
for (const name of ['client.js', 'config.js', 'index.js', 'deploy-commands.js', 'commands', 'events', 'modules', 'models']) {
    fs.cpSync(path.join(__dirname, '..', name), path.join(root, name), {recursive: true});
}
fs.symlinkSync(path.resolve(__dirname, '../node_modules'), path.join(root, 'node_modules'), 'junction');
fs.writeFileSync(path.join(root, 'config.json'), JSON.stringify(config));
fs.writeFileSync(path.join(root, '.env'), 'DISCORD_TOKEN=test\nOPENAI_API_KEY=test\n');
fs.mkdirSync(path.join(root, 'config'));
fs.writeFileSync(path.join(root, 'config/config.json'), JSON.stringify({
    [process.env.NODE_ENV || 'development']: {dialect: 'sqlite', storage: ':memory:', logging: false}
}));

const client = load('./client');
const {Recruit, RoleNotification, VC, VCGenerator, CostOverview} = load('./models');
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
    await client.destroy();
    fs.rmSync(root, {recursive: true, force: true});
});

test('startup and deployment agree on active features and use only standard intents', async t => {
    const commands = ['contributions', 'costs', 'recruits', 'role-notification', 'vc'];
    const login = t.mock.method(client, 'login', async () => {});
    const schedule = t.mock.method(cron, 'schedule', () => {});
    const put = t.mock.method(REST.prototype, 'put', async () => {});
    await load('./index');
    load('./deploy-commands');
    assert.equal(login.mock.callCount(), 1);
    assert.equal(client.options.intents.bitfield, 1 | 4 | 128 | 512);
    assert.deepEqual([...load('./modules/commands').commands.keys()].sort(), commands);
    assert.deepEqual(put.mock.calls[0].arguments[1].body.map(c => c.name).sort(), commands);
    for (const command of put.mock.calls[0].arguments[1].body) {
        assert.deepEqual(command.contexts, [0]);
        if (!['vc', 'recruits'].includes(command.name)) assert.equal(command.default_member_permissions, '8');
    }
    assert.equal(client.listenerCount('guildMemberAdd'), 0);
    assert.equal(client.listenerCount('guildMemberUpdate'), 0);
    assert.equal(client.listenerCount('guildAuditLogEntryCreate'), 1);
    client.user = {tag: 'test'};
    client.emit(Events.ClientReady, client);
    assert.deepEqual(schedule.mock.calls.map(c => c.arguments[0]), ['0 * * * *', '*/15 * * * *']);
    const reply = t.mock.fn();
    await load('./events/interactionCreate').execute({
        client, isChatInputCommand: () => false, isButton: () => true, customId: 'seed-server1', isAutocomplete: () => false, reply
    });
    assert.equal(reply.mock.calls[0].arguments[0].flags, MessageFlags.Ephemeral);
});

function fixture(...roleIds) {
    const sent = {};
    const guild = {
        client, id: config.guildId, iconURL: () => 'https://example.com/icon.png', systemChannelId: 'joins',
        roles: {cache: new Map([[config.recruitRoleId, {id: config.recruitRoleId}]])},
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
    assert.equal(sent[config.newDiscordMemberChannelId].content, '<@42>');
    assert.equal(sent[config.newDiscordMemberChannelId].embeds[0].description, 'Hello Player');
    let thread;
    await messages.execute({guild, author, channelId: config.threadedChannels[0], startThread: data => { thread = data; }});
    assert.equal(thread.name, "Player's feedback discussion");
});

test('audit changes track recruits, send DMs and announcements, and ignore role removals for timeouts', async () => {
    await RoleNotification.create({role: config.recruitRoleId, message: '{"content":"Hi"}', channel: 'announcements'});
    const {change, sent} = fixture(config.recruitRoleId, config.timeoutRoleId);
    await change('$add', config.recruitRoleId, config.timeoutRoleId);
    const recruit = await Recruit.findOne({where: {discordId: '42'}});
    assert.equal(recruit.guildId, config.guildId);
    assert.equal(recruit.periodEnd.getMonth(), (recruit.periodStart.getMonth() + 1) % 12);
    assert.equal(sent.dm.content, 'Hi');
    assert.match(sent[config.roleNotificationConfirmationChannel].embeds[0].title, /Successfully/);
    assert.match(sent.announcements.embeds[0].description, /Welcome recruit/);
    assert.equal(sent.removed, config.timeoutRoleId);
    assert.equal(sent.timeout, 300000);
    delete sent.timeout;
    await change('$remove', config.timeoutRoleId, config.recruitRoleId);
    assert.equal(sent.timeout, undefined);
    assert.equal(await Recruit.count(), 0);
});

test('ignored and stale audit entries cannot trigger moderation or notifications', async () => {
    const {change, guild, sent} = fixture();
    await change('$add', config.timeoutRoleId, config.recruitRoleId);
    guild.members.fetch = async () => assert.fail('Unexpected member fetch');
    await change('$add', 'unrelated');
    await audit.execute({action: AuditLogEvent.MemberUpdate}, guild);
    assert.deepEqual(sent, {});
    assert.equal(await Recruit.count(), 0);
});

test('recruit expiry checks current roles, sends once and drops stale records', async () => {
    const {guild, member, sent} = fixture(config.recruitRoleId);
    const bot = {guilds: {fetch: async () => guild}};
    const recruit = await Recruit.create({guildId: guild.id, discordId: member.id, periodEnd: new Date(0)});
    guild.roles.cache.clear();
    await sendRecruitNotifications(bot);
    assert.equal(sent[config.recruitmentAdminChannel], undefined);
    assert.equal(await Recruit.count(), 1);
    guild.roles.cache.set(config.recruitRoleId, {id: config.recruitRoleId});
    await sendRecruitNotifications(bot);
    assert.match(sent[config.recruitmentAdminChannel].embeds[0].data.description, /<@42>/);
    delete sent[config.recruitmentAdminChannel];
    await sendRecruitNotifications(bot);
    assert.equal(sent[config.recruitmentAdminChannel], undefined);
    await recruit.reload();
    assert.equal(recruit.notificationSent, true);
    await recruit.update({notificationSent: false});
    member.roles.cache.clear();
    await sendRecruitNotifications(bot);
    assert.equal(sent[config.recruitmentAdminChannel], undefined);
    assert.equal(await Recruit.count(), 0);
});

test('voice channel generation and cleanup work with uncached members', async () => {
    const voice = load('./events/voiceStateUpdate');
    await VCGenerator.create({id: 'generator', parentId: 'parent'});
    let moved, deleted = false;
    const channel = {id: 'vc', delete: async () => { deleted = true; }};
    const guild = {
        id: config.guildId,
        channels: {create: async () => channel},
        members: {fetch: async id => ({id, displayName: 'Player', voice: {setChannel: vc => { moved = vc; }}})},
        voiceStates: {cache: new Collection([['42', {channelId: 'vc'}]])}
    };
    await voice.execute({channelId: null}, {guild, id: '42', channelId: 'generator'});
    assert.equal(moved, channel);
    assert.equal((await VC.findByPk('vc')).owner, '42');
    const old = {guild, channel, channelId: 'vc'};
    await voice.execute(old, {guild, channelId: null});
    assert.equal(deleted, false);
    guild.voiceStates.cache.clear();
    await voice.execute(old, {guild, channelId: null});
    assert.equal(deleted, true);
});

function command(name, subcommand, admin = false) {
    return {
        commandName: name,
        guildId: config.guildId,
        inCachedGuild: () => true,
        isAutocomplete: () => false,
        isChatInputCommand: () => true,
        options: {getSubcommand: () => subcommand},
        member: {roles: {cache: new Map()}},
        memberPermissions: new PermissionsBitField(admin ? 8n : 0n)
    };
}

test('management commands require Administrator, even with the clan admin role', async t => {
    const {canExecute} = load('./modules/commands');
    const {execute} = load('./events/interactionCreate');
    for (const [name, sub] of [['role-notification'], ['costs', 'list'], ['contributions', 'add'], ['vc', 'generate']]) {
        const denied = command(name, sub);
        denied.member.roles.cache.set(config.adminRoleId, {});
        denied.reply = t.mock.fn();
        await execute(denied);
        assert.equal(denied.reply.mock.calls[0].arguments[0].flags, MessageFlags.Ephemeral);
        const allowed = command(name, sub, true);
        assert.equal(canExecute(allowed), true);
        allowed.guildId = 'other';
        assert.equal(canExecute(allowed), false);
        allowed.inCachedGuild = () => false;
        assert.equal(canExecute(allowed), false);
    }
    const recruit = command('recruits', 'list');
    assert.equal(canExecute(recruit), false);
    recruit.member.roles.cache.set(config.adminRoleId, {});
    assert.equal(canExecute(recruit), true);
    for (const action of ['claim', 'rename', 'limit']) assert.equal(canExecute(command('vc', action)), true);
});

test('a non-owner cannot edit or claim an occupied voice channel', async t => {
    await VC.create({id: 'owned', owner: 'owner'});
    for (const action of ['rename', 'limit', 'claim']) {
        const interaction = command('vc', action);
        interaction.guild = {voiceStates: {cache: new Map([['owner', {channelId: 'owned'}]])}};
        interaction.member.voice = {channel: {}, channelId: 'owned'};
        interaction.member.id = 'someoneElse';
        interaction.deferReply = t.mock.fn();
        interaction.editReply = t.mock.fn();
        await load('./events/interactionCreate').execute(interaction);
        assert.match(interaction.editReply.mock.calls[0].arguments[0].content, /not the owner|Owner is still/);
    }
    assert.equal((await VC.findByPk('owned')).owner, 'owner');
    await VC.destroy({where: {id: 'owned'}});
});

test('failed commands use deferred replies and logs omit API request data', async t => {
    const log = t.mock.method(console, 'error', () => {});
    const interaction = command('costs', 'list', true);
    interaction.deferReply = t.mock.fn();
    interaction.editReply = t.mock.fn();
    const handler = load('./modules/commands').commands.get('costs');
    t.mock.method(handler, 'execute', async () => { throw new Error('test-private-data'); });
    await load('./events/interactionCreate').execute(interaction);
    assert.equal(interaction.deferReply.mock.callCount(), 1);
    assert.equal(interaction.editReply.mock.callCount(), 1);
    assert.doesNotMatch(JSON.stringify(log.mock.calls[0].arguments), /test-private-data/);
});

test('cleanup retains records on temporary errors and removes only confirmed missing items', async t => {
    t.mock.method(console, 'error', () => {});
    const {guild} = fixture();
    guild.available = true;
    guild.members.me = {permissions: new PermissionsBitField(8n)};
    guild.systemChannelFlags = {has: () => false};
    guild.systemChannel = {permissionsFor: () => guild.members.me.permissions};
    guild.roles.cache.set(config.timeoutRoleId, {});
    await VC.bulkCreate([{id: 'missing', owner: '42'}, {id: 'retry', owner: '42'}]);
    for (const channelId of ['missing', 'retry', 'missing-message']) {
        await CostOverview.create({channelId, guildId: guild.id, messageId: '5'});
    }
    guild.channels.fetch = async id => {
        if (id === 'missing') throw Object.assign(new Error(), {code: 10003});
        if (id === 'retry') throw new Error('Network error');
        return {messages: {fetch: async () => { throw Object.assign(new Error(), {code: 10008}); }}};
    };
    await load('./events/ready').execute({user: {tag: 'test'}, guilds: {cache: new Map([[guild.id, guild]])}});
    assert.deepEqual((await VC.findAll()).map(v => v.id), ['retry']);
    assert.deepEqual((await CostOverview.findAll()).map(v => v.channelId), ['retry']);
});

test('role DM options allow content and embeds only', () => {
    const {roleMessage} = load('./modules/roleMessage');
    assert.equal(roleMessage('{"content":"Hi","embeds":[],"attachments":[]}').content, 'Hi');
    assert.deepEqual(roleMessage('{"content":"Hi","embeds":null,"attachments":[]}').embeds, []);
    assert.throws(() => roleMessage('{"content":"Hi","files":["file"]}'));
    assert.throws(() => roleMessage('{}'));
});

test('configuration fails closed for invalid IDs, missing credentials and legacy secrets', () => {
    const file = path.join(root, 'config.json');
    const env = path.join(root, '.env');
    const check = () => { delete require.cache[load.resolve('./config')]; load('./config'); };
    fs.writeFileSync(file, JSON.stringify({...config, clientId: 123, token: 'test-legacy-token'}));
    assert.throws(check, error => /clientId/.test(error.message) && !error.message.includes('test-legacy-token'));
    fs.writeFileSync(file, JSON.stringify(config));
    fs.writeFileSync(env, '');
    assert.throws(check, /DISCORD_TOKEN.*OPENAI_API_KEY/);
});
