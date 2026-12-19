const {EmbedBuilder} = require('discord.js');

// Never forward arbitrary Discord.js options such as local files from saved JSON.
function roleMessage(json) {
    const data = JSON.parse(json);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid message');
    if (Object.keys(data).some(key => !['content', 'embeds', 'attachments'].includes(key))) {
        throw new Error('Unsupported message option');
    }
    const {content} = data;
    const embeds = data.embeds ?? [];
    const attachments = data.attachments ?? [];
    if (content != null && (typeof content !== 'string' || content.length > 2000)) throw new Error('Invalid content');
    if (!Array.isArray(attachments) || attachments.length) throw new Error('Attachments are unsupported');
    if (!Array.isArray(embeds) || embeds.length > 10 || (!content?.trim() && !embeds.length)) {
        throw new Error('Invalid embeds');
    }
    return {content: content ?? undefined, embeds: embeds.map(embed => new EmbedBuilder(embed).toJSON())};
}

module.exports = {roleMessage};
