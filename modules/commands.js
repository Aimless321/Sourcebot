const {Collection, InteractionContextType, PermissionFlagsBits} = require('discord.js');
const {adminRoleId, guildId} = require('../config');

const commands = new Collection();
for (const command of [
    require('../commands/costs'),
    require('../commands/contributions'),
    require('../commands/roleNotifications'),
    require('../commands/recruit'),
    require('../commands/vcCommands')
]) {
    const {name} = command.data;
    command.data.setContexts(InteractionContextType.Guild);
    if (name !== 'vc' && name !== 'recruits') {
        command.data.setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
    }
    commands.set(name, command);
}

function canExecute(interaction) {
    if (!interaction.inCachedGuild() || interaction.guildId !== guildId) return false;
    if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) return true;
    if (interaction.commandName === 'recruits') return interaction.member.roles.cache.has(adminRoleId);
    // Owners and claimants are checked against the actual voice state by the VC handler.
    return interaction.commandName === 'vc' && ['claim', 'rename', 'limit'].includes(interaction.options.getSubcommand());
}

module.exports = {commands, canExecute};
