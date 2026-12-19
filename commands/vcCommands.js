const {SlashCommandBuilder, ChannelType} = require('discord.js');
const {VCGenerator, VC} = require('../models');

async function ownedChannel(interaction) {
    const member = interaction.member;
    const voiceState = member.voice;

    const channel = voiceState.channel;
    if (!channel) {
        await interaction.editReply({content: 'You\'re not currently in a voice channel'});
        return false;
    }

    const vcModel = await VC.findByPk(voiceState.channelId);
    if (!vcModel || vcModel.owner !== member.id || member.voice.channelId !== channel.id) {
        await interaction.editReply({content: 'You\'re not the owner of your current channel'});
        return false;
    }

    return channel;
}

async function claim(interaction) {
    const voiceState = interaction.member.voice;

    if (!voiceState.channel) {
        return interaction.editReply({content: 'You\'re not currently in a voice channel'});
    }

    const vcModel = await VC.findByPk(voiceState.channelId);
    if (!vcModel) {
        return interaction.editReply({content: 'Invalid voice channel to claim'});
    }

    if (vcModel.owner === interaction.member.id) {
        return interaction.editReply({content: 'You\'re already the owner of this channel'});

    }

    if (interaction.member.voice.channelId !== vcModel.id) {
        return interaction.editReply('You changed channels. Try again.');
    }
    if (interaction.guild.voiceStates.cache.get(vcModel.owner)?.channelId === vcModel.id) {
        return interaction.editReply({content: 'Owner is still in the channel'});
    }

    const [claimed] = await VC.update({owner: interaction.member.id}, {where: {id: vcModel.id, owner: vcModel.owner}});
    return interaction.editReply(claimed ? 'Successfully claimed the channel.' : 'The owner changed. Try again.');
}


async function rename(interaction) {
    const channel = await ownedChannel(interaction);
    if (!channel) return;
    const newName = interaction.options.getString('name');
    await channel.setName(newName);

    return interaction.editReply({content: 'Channel has been renamed'});
}

async function limit(interaction) {
    const channel = await ownedChannel(interaction);
    if (!channel) return;
    const limit = interaction.options.getInteger('limit')

    if (limit < 0 || limit > 99) {
        return interaction.editReply({content: 'Limit has to be between 0 and 99'});
    }

    await channel.setUserLimit(limit);

    return interaction.editReply({content: `Updated limit to ${limit}`});
}

async function generate(interaction) {
    const name = interaction.options.getString('name');

    const channel = await interaction.guild.channels.create({
        name: 'Voice Channels',
        type: ChannelType.GuildCategory
    });

    const vc = await interaction.guild.channels.create({
        name: 'Join To Create VC',
        parent: channel,
        type: ChannelType.GuildVoice
    });

    const vcGenModel = VCGenerator.build({id: vc.id, name, parentId: channel.id})
    await vcGenModel.save();

    return interaction.editReply({content: `Creating vc generator with ${name}. id ${vc.id}`});
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('vc')
        .setDescription('Main command for VCs')
        .addSubcommand(subcommand =>
            subcommand
                .setName('claim')
                .setDescription('Claim the voice channel you\'re currently in')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('rename')
                .setDescription('Rename your voice channel')
                .addStringOption(option => option.setName('name').setDescription('New name for your voice channel').setRequired(true).setMaxLength(100))
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('limit')
                .setDescription('Set a limit on your voice channel')
                .addIntegerOption(option => option.setName('limit').setDescription('Amount of people').setRequired(true).setMinValue(0).setMaxValue(99))
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('generate')
                .setDescription('Create a new generator channel')
                .addStringOption(option => option.setName('name').setDescription('Naming scheme to use for generated channels'))
        ),
    async execute(interaction) {
        switch (interaction.options.getSubcommand()) {
            case 'claim':
                return await claim(interaction);
            case 'rename':
                return await rename(interaction);
            case 'limit':
                return await limit(interaction);
            case 'generate':
                return await generate(interaction);
        }

        return interaction.editReply({content: 'Invalid command, use one of the subcommands'});
    },
};
