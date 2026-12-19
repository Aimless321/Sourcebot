const {Recruit} = require('../models');
const {Op} = require('sequelize');
const {recruitmentAdminChannel, recruitRoleId} = require('../config.json');
const {EmbedBuilder, RESTJSONErrorCodes} = require('discord.js');

async function sendRecruitNotifications(client) {
    const recruits = await Recruit.findAll({
        where: {
            periodEnd: {[Op.lte]: new Date()},
            notificationSent: false
        }
    });

    for (const recruit of recruits) {
        try {
            const guild = await client.guilds.fetch(recruit.guildId);
            if (!guild.roles.cache.has(recruitRoleId)) continue;
            // A role removal or departure while offline won't be in the member cache.
            const member = await guild.members.fetch({user: recruit.discordId, force: true});
            if (!member.roles.cache.has(recruitRoleId)) {
                await recruit.destroy();
                continue;
            }

            const embed = new EmbedBuilder()
                .setTitle('Recruitment period expired')
                .setColor(0xF1C40F)
                .setDescription(`1 month has passed since the promotion of ${member.toString()}`);
            const adminChannel = await guild.channels.fetch(recruitmentAdminChannel);
            await adminChannel.send({embeds: [embed]});
            await recruit.update({notificationSent: true});
        } catch (error) {
            if (error.code === RESTJSONErrorCodes.UnknownMember) {
                await recruit.destroy();
            } else {
                console.error(`Could not process recruit ${recruit.discordId}, will retry`, error);
            }
        }
    }
}

module.exports = {sendRecruitNotifications};
