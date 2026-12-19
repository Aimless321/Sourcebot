const {VCGenerator, VC} = require('../models/');
const {ChannelType} = require('discord.js');
const {guildId, musicBotId} = require('../config');

async function removeEmptyVC(oldState) {
    const channel = await VC.findByPk(oldState.channelId);
    if (channel === null) {
        return;
    }

    const oldChannel = oldState.channel;
    const occupied = oldState.guild.voiceStates.cache.some(state => state.channelId === oldState.channelId);
    if (oldChannel && !occupied) {
        await oldChannel.delete();
        await channel.destroy();
    }
}

async function createNewVC(newState) {
    const channel = await VCGenerator.findByPk(newState.channelId);
    if (channel === null) {
        return;
    }

    const owner = newState.member ?? await newState.guild.members.fetch(newState.id);

    const vc = await newState.guild.channels.create({
        name: `${owner.displayName}'s channel`,
        parent: channel.parentId,
        type: ChannelType.GuildVoice
    });

    await owner.voice.setChannel(vc);

    const vcModel = VC.build({id: vc.id, owner: owner.id})
    await vcModel.save();
}

async function changeAudioQuality(newState) {
    if (newState.id !== musicBotId) {
        return;
    }

    const channel = await VC.findByPk(newState.channelId);
    if (channel === null) {
        return;
    }

    await newState.channel.setBitrate(384000);
}

module.exports = {
    name: 'voiceStateUpdate',
    async execute(oldState, newState) {
        if (newState.guild.id !== guildId) return;
        if (oldState.channelId === newState.channelId) return;
        if (oldState.channelId) await removeEmptyVC(oldState);

        if (!newState.channelId) {
            return;
        }

        // Check if its a generator channel and make a new VC if yes
        await createNewVC(newState);

        await changeAudioQuality(newState);
    },
};
