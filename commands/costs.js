const {SlashCommandBuilder} = require('discord.js');
const {listReply} = require('../modules/listReply');
const {Cost, CostOverview} = require("../models");
const {getCostsEmbed, updateCostOverviews} = require("../modules/costs");

async function overview(interaction) {
    const costOverview = await getCostsEmbed();
    const message = await interaction.channel.send(costOverview)

    const model = CostOverview.build({
        guildId: interaction.guildId,
        channelId: interaction.channelId,
        messageId: message.id
    });
    await model.save();

    return interaction.editReply({content: `Costs overview generated`});
}

async function addCost(interaction) {
    const title = interaction.options.getString('title');
    const amount = interaction.options.getInteger('amount');

    const model = Cost.build({title, amount});
    await model.save();

    await updateCostOverviews(interaction.client);

    return await interaction.editReply({content: `Cost added for ${title}: ${(amount / 100).toFixed(2)}`})
}

async function listCosts(interaction) {
    const items = await Cost.findAll({order: [['id', 'ASC']]});
    return listReply(interaction, 'All costs', items.map(item =>
        `${item.id}. ${item.title}: €${(item.amount / 100).toFixed(2)}`));
}

async function removeCost(interaction) {
    const idToRemove = interaction.options.getInteger('id');
    const count = await Cost.destroy({where: {id: idToRemove}});

    if (count > 0) {
        await updateCostOverviews(interaction.client);

        return await interaction.editReply({content: `Removed cost with id: ${idToRemove}`});
    }

    return await interaction.editReply({content: `Can not find cost with id: ${idToRemove}`});
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('costs')
        .setDescription('costs')
        .addSubcommand(subcommand =>
            subcommand
                .setName('overview')
                .setDescription('Generate a costs overview in the current channel')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('add')
                .addStringOption(input => input.setName('title').setMaxLength(120).setDescription('Title of the cost').setRequired(true))
                .addIntegerOption(input => input.setName('amount').setDescription('Amount in cents').setMinValue(1).setRequired(true))
                .setDescription('Add cost to the overview')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('list')
                .setDescription('Get an overview of all added costs')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('remove')
                .addIntegerOption(input => input.setName('id').setDescription('Id of cost to remove, see the cost list').setRequired(true))
                .setDescription('Remove a added cost by id')
        )
    ,
    async execute(interaction) {
        switch (interaction.options.getSubcommand()) {
            case 'overview':
                return await overview(interaction);
            case 'add':
                return await addCost(interaction);
            case 'list':
                return await listCosts(interaction);
            case 'remove':
                return await removeCost(interaction);
        }

        return interaction.editReply({content: 'Invalid command, use one of the subcommands'});
    },
};