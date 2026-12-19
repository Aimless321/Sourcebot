const {Client, GatewayIntentBits} = require("discord.js");

const client = new Client({
    allowedMentions: {parse: ['users'], repliedUser: false},
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildModeration,
        GatewayIntentBits.GuildMessages
    ]
});

module.exports = client;
