const {MessageFlags} = require('discord.js');
const {commands, canExecute} = require('../modules/commands');
const {reportError} = require('../modules/errors');

const flags = MessageFlags.Ephemeral;

module.exports = {
    name: 'interactionCreate',
    async execute(interaction) {
        if (interaction.isAutocomplete()) return interaction.respond([]);
        if (!interaction.isChatInputCommand() && !interaction.isButton()) return;
        const handler = interaction.isChatInputCommand() && commands.get(interaction.commandName);
        if (!handler) return interaction.reply({content: 'This feature is no longer available.', flags});
        if (!canExecute(interaction)) {
            return interaction.reply({content: 'You do not have permission for this command.', flags});
        }

        await interaction.deferReply({flags});
        try {
            await handler.execute(interaction);
        } catch (error) {
            reportError(`Command /${interaction.commandName} failed`, error);
            const content = 'The command could not finish. Check the result before retrying.';
            if (interaction.replied) return interaction.followUp({content, flags});
            return interaction.editReply({content});
        }
    },
};
