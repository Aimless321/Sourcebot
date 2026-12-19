const {SlashCommandBuilder, time, userMention} = require('discord.js');
const {Recruit} = require('../models');
const {listReply} = require('../modules/listReply');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('recruits')
        .setDescription('Recruit tracking')
        .addSubcommand(subcommand => subcommand.setName('list').setDescription('Get an overview of all tracked recruits')),
    async execute(interaction) {
        const recruits = await Recruit.findAll({where: {guildId: interaction.guildId}, order: [['id', 'ASC']]});
        return listReply(interaction, 'All tracked recruits', recruits.map(recruit =>
            `${recruit.id}. ${userMention(recruit.discordId)}: ${time(recruit.periodStart, 'D')} - ${time(recruit.periodEnd, 'D')}`));
    },
};
