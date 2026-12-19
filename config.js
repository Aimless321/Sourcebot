const fs = require('node:fs');
const path = require('node:path');
const {parseEnv} = require('node:util');

function loadConfig() {
    const file = path.join(__dirname, 'config.json');
    if (!fs.existsSync(file)) throw new Error('Missing config.json. Copy config.example.json and set the server IDs.');
    let settings;
    try {
        settings = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        throw new Error('Cannot read config.json as JSON.');
    }
    const envFile = path.join(__dirname, '.env');
    const env = fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')) : {};
    const token = process.env.DISCORD_TOKEN ?? env.DISCORD_TOKEN;
    const chatGPTApiKey = process.env.OPENAI_API_KEY ?? env.OPENAI_API_KEY;
    const errors = [];
    if (!settings || Array.isArray(settings) || typeof settings !== 'object') throw new Error('Invalid config.json object');
    const ids = ['guildId', 'clientId', 'adminRoleId', 'musicBotId', 'recruitRoleId',
        'roleNotificationConfirmationChannel', 'recruitmentAdminChannel', 'newDiscordMemberChannelId'];
    if (settings.timeoutRoleId != null) ids.push('timeoutRoleId');
    const validId = id => typeof id === 'string' && /^[1-9]\d{16,19}$/.test(id);
    for (const key of ids) {
        if (!validId(settings[key])) errors.push(key);
    }
    if (settings.adminRoleId === settings.guildId) errors.push('adminRoleId cannot be @everyone');
    if (!Array.isArray(settings.threadedChannels) || !settings.threadedChannels.every(validId)) errors.push('threadedChannels');
    if (!URL.canParse(settings.patreonUrl) || new URL(settings.patreonUrl).protocol !== 'https:') errors.push('patreonUrl');
    if (!token?.trim()) errors.push('DISCORD_TOKEN');
    if (!chatGPTApiKey?.trim()) errors.push('OPENAI_API_KEY');
    const allowed = new Set([...ids, 'timeoutRoleId', 'threadedChannels', 'patreonUrl']);
    const obsolete = Object.keys(settings).filter(key => !allowed.has(key));
    if (obsolete.length) errors.push('remove obsolete config keys ' + obsolete.join(', '));
    if (errors.length) throw new Error('Check Sourcebot settings — ' + errors.join(', '));
    return Object.freeze({...settings, token, chatGPTApiKey});
}

module.exports = loadConfig();
