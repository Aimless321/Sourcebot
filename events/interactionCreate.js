module.exports = {
    name: 'interactionCreate',
    async execute(interaction) {
        let handler;
        if (interaction.isButton()) {
            handler = interaction.client.buttons.get(interaction.customId);
        } else if (interaction.isChatInputCommand() || interaction.isAutocomplete()) {
            handler = interaction.client.commands.get(interaction.commandName);
        } else {
            return;
        }

        if (!handler) {
            // Old buttons outlive command registration, and Discord may cache old commands.
            if (interaction.isAutocomplete()) return interaction.respond([]);
            return interaction.reply({content: 'This feature is no longer available.', ephemeral: true});
        }

        try {
            if (interaction.isAutocomplete()) {
                await handler.autocomplete(interaction);
            } else {
                await handler.execute(interaction);
            }
        } catch (error) {
            console.error(error);
            await interaction.reply({content: 'There was an error while executing this command!', ephemeral: true});
        }
    },
};
