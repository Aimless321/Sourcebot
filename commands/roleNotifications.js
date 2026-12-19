const {SlashCommandBuilder, ChannelType} = require('discord.js');
const {RoleNotification} = require('../models');
const {roleMessage} = require('../modules/roleMessage');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('role-notification')
        .setDescription('Send users a DM when they receive a role')
        .addRoleOption(option => option.setName('role').setDescription('Role to watch').setRequired(true))
        .addStringOption(option => option.setName('message').setDescription('JSON with content or embeds').setRequired(true))
        .addChannelOption(option => option.setName('announcement-channel')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setDescription('Optional channel for a welcome announcement')),
    async execute(interaction) {
        const role = interaction.options.getRole('role', true);
        const channel = interaction.options.getChannel('announcement-channel');
        let message;
        try {
            message = roleMessage(interaction.options.getString('message', true));
        } catch {
            return interaction.editReply('Provide valid message JSON with content or embeds only.');
        }
        await RoleNotification.upsert({role: role.id, message: JSON.stringify(message), channel: channel?.id ?? null});
        return interaction.editReply('Saved role notification.');
    },
};
