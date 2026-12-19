const {patreonUrl, guildId} = require('../config');
const {Cost, CostOverview} = require('../models');
const {EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle} = require('discord.js');
const {reportError} = require('./errors');

async function getCostsEmbed() {
    const costs = await Cost.findAll({order: [["amount", "DESC"]]});

    let totalCosts = 0;
    let costsString = "";
    for (const cost of costs) {
        totalCosts += cost.amount;
        costsString += `• ${cost.title}: €${(cost.amount / 100).toFixed(2)}\n`;
    }

    const embed = new EmbedBuilder()
        .setColor(0xd4af37)
        .setTitle("Support The Circle! 💥")
        .setDescription(
            "Your donation supports our community and allows us to keep our servers thriving. " +
            "Enjoy one of the most affordable VIP access options available, offering premium benefits without breaking the bank. " +
            "All expenses are covered by contributions made through our [Patreon](https://www.patreon.com/CircleGaming)."
        )
        .addFields(
            {
                name: "Monthly Cost Breakdown 💸",
                value: `${costsString}**Total:** €${(totalCosts / 100).toFixed(2)}\n`,
                inline: false
            },
            {
                name: "Why Donate? 🎖️",
                value: "• **Skip the Queue:** Instantly access VIP servers without waiting.\n" +
                    "• **Exclusive Commands:** Unlock special Discord & in-game perks.\n" +
                    "• **VIP Perks:** Enjoy bonus VIP days to share with a friend.",
                inline: false
            }
        )
        .setFooter({
            text: "Support The Circle by donating today.",
            iconURL: "https://cdn.discordapp.com/attachments/1008449825982926938/1341353683572621362/the-circle-large-rotating.gif?ex=67b5b077&is=67b45ef7&hm=c4dee7c2e67bd744b273ca30f5afb2c00316fe38b6a505d85c833512b86b5276&"
        })

    const buttons = new ActionRowBuilder()
        .addComponents(
            new ButtonBuilder()
                .setLabel("Donate Here")
                .setURL(patreonUrl)
                .setStyle(ButtonStyle.Link)
        );

    return {embeds: [embed], components: [buttons]};
}

module.exports = {
    getCostsEmbed,
    async updateCostOverviews(client) {
        console.info('Updating cost overviews');

        const overviews = await CostOverview.findAll({where: {guildId}});
        if (!overviews.length) return;
        const embed = await getCostsEmbed();
        for (const overview of overviews) {
            try {
                const channel = await client.channels.fetch(overview.channelId);
                const message = await channel.messages.fetch(overview.messageId);
                await message.edit(embed);
            } catch (error) {
                reportError(`Could not update cost overview ${overview.id}, will retry`, error);
            }
        }
    }
};
