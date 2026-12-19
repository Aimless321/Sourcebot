const {Events, RESTJSONErrorCodes, PermissionFlagsBits, SystemChannelFlagsBitField} = require('discord.js');
const {VC, CostOverview} = require('../models');
const {reportError} = require('../modules/errors');
const {guildId, recruitRoleId, timeoutRoleId} = require('../config');

function checkMemberAutomations(guild) {
    if (!guild.available) return;
    const me = guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
        console.warn(`[${guild.id}] Grant View Audit Log for recruitment, role notifications and timeouts.`);
    }
    if (!guild.roles.cache.has(recruitRoleId)) {
        console.warn(`[${guild.id}] Recruit role missing. Check recruitRoleId before resuming recruitment tracking.`);
    }
    if (timeoutRoleId && !guild.roles.cache.has(timeoutRoleId)) {
        console.warn(`[${guild.id}] Timeout role missing. Automatic timeouts are inactive.`);
    }

    if (!guild.systemChannelId || guild.systemChannelFlags.has(SystemChannelFlagsBitField.Flags.SuppressJoinNotifications)) {
        console.warn(`[${guild.id}] Enable system join messages in a channel Sourcebot can view for AI welcomes.`);
    } else if (!me || !guild.systemChannel?.permissionsFor(me)?.has(PermissionFlagsBits.ViewChannel)) {
        console.warn(`[${guild.id}] Sourcebot needs View Channel in the system channel for AI welcomes.`);
    }
}

module.exports = {
    name: Events.ClientReady,
    once: true,
    async execute(client) {
        console.info(`Ready! Logged in as ${client.user.tag}`);
        const guild = client.guilds.cache.get(guildId);
        if (!guild?.available) {
            console.warn('Configured server unavailable. Skipping startup cleanup.');
            return;
        }
        checkMemberAutomations(guild);

        for (const vc of await VC.findAll()) {
            try {
                await guild.channels.fetch(vc.id, {force: true});
            } catch (error) {
                if (error.code === RESTJSONErrorCodes.UnknownChannel) await vc.destroy();
                else reportError(`Could not verify voice channel ${vc.id}`, error);
            }
        }

        for (const overview of await CostOverview.findAll({where: {guildId}})) {
            try {
                const channel = await guild.channels.fetch(overview.channelId, {force: true});
                await channel.messages.fetch(overview.messageId);
            } catch (error) {
                if ([RESTJSONErrorCodes.UnknownChannel, RESTJSONErrorCodes.UnknownMessage].includes(error.code)) {
                    await overview.destroy();
                } else {
                    reportError(`Could not verify cost overview ${overview.id}`, error);
                }
            }
        }
    },
};
