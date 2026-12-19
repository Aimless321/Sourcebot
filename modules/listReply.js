const {MessageFlags} = require('discord.js');

async function listReply(interaction, title, lines) {
    const pages = [];
    let page = '';
    for (const line of lines) {
        if (page && page.length + line.length + 1 > 4096) {
            pages.push(page);
            page = '';
        }
        page += (page ? '\n' : '') + line;
    }
    pages.push(page || 'No entries.');
    for (const [index, description] of pages.entries()) {
        const embeds = [{title, description, color: 0x3498DB}];
        if (!index) await interaction.editReply({embeds});
        else await interaction.followUp({embeds, flags: MessageFlags.Ephemeral});
    }
}

module.exports = {listReply};
