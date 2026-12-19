const {SlashCommandBuilder, userMention} = require('discord.js');
const {listReply} = require('../modules/listReply');
const {Contribution} = require("../models");
const {updateCostOverviews} = require("../modules/costs");

async function addContribution(interaction) {
    const user = interaction.options.getUser('user');
    const amount = interaction.options.getInteger('amount');

    await Contribution.upsert({discordId: user.id, amount});

    await updateCostOverviews(interaction.client);

    return await interaction.editReply({content: `Contribution added for ${user.toString()}: ${(amount / 100).toFixed(2)}`})
}

async function listContributions(interaction) {
    const items = await Contribution.findAll({order: [['id', 'ASC']]});
    return listReply(interaction, 'All contributions', items.map(item =>
        `${item.id}. ${userMention(item.discordId)}: €${(item.amount / 100).toFixed(2)}`));
}

async function removeContribution(interaction) {
    const user = interaction.options.getUser('user');
    const count = await Contribution.destroy({where: {discordId: user.id}});

    if (count > 0) {
        await updateCostOverviews(interaction.client);

        return await interaction.editReply({content: `Removed contribution of ${user.toString()}`});
    }

    return await interaction.editReply({content: `Can not find contribution of ${user.toString()}`});
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('contributions')
        .setDescription('contributions')
        .addSubcommand(subcommand =>
            subcommand
                .setName('add')
                .addUserOption(input => input.setName('user').setDescription('Who this contribution belongs to').setRequired(true))
                .addIntegerOption(input => input.setName('amount').setDescription('Amount in cents').setMinValue(1).setRequired(true))
                .setDescription('Add contributions to the overview')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('list')
                .setDescription('Get an overview of all added contributions')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('remove')
                .addUserOption(input => input.setName('user').setDescription('Remove contribution of user').setRequired(true))
                .setDescription('Remove a contribution')
        )
    ,
    async execute(interaction) {
        switch (interaction.options.getSubcommand()) {
            case 'add':
                return await addContribution(interaction);
            case 'list':
                return await listContributions(interaction);
            case 'remove':
                return await removeContribution(interaction);
        }

        return interaction.editReply({content: 'Invalid command, use one of the subcommands'});
    },
};