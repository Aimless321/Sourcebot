const {PermissionFlagsBits, SystemChannelFlagsBitField} = require('discord.js');
const {VC, CostOverview} = require('../models');
const {recruitRoleId, timeoutRoleId} = require('../config.json');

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
    name: 'ready',
    once: true,
    async execute(client) {
        console.info(`Ready! Logged in as ${client.user.tag}`);
        client.guilds.cache.forEach(checkMemberAutomations);

        const VCs = await VC.findAll();
        let numClean = 0;

        for (const vc of VCs) {
            try {
                await client.channels.fetch(vc.id)
            } catch(e) {
                if (e.rawError.message !== "Unknown Channel") {
                    continue;
                }

                await vc.destroy();
                numClean++;
            }
        }

        console.info(`Cleaned ${numClean} VC models`);


        const overviews = await CostOverview.findAll();

        for (const overview of overviews) {
            let channel;
            try {
                channel = await client.channels.fetch(overview.channelId);
            } catch(e) {
                if (e.rawError.message === "Unknown Channel") {
                    await overview.destroy();
                    continue;
                }
            }

            try {
                await channel.messages.fetch(overview.messageId);
            } catch(e) {
                if (e.rawError.message === "Unknown Message") {
                    await overview.destroy();
                }
            }
        }
    },
};
