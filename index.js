const fs = require('node:fs');
const path = require('node:path');
const {Events} = require('discord.js');
const {token} = require('./config');
const client = require('./client');
const cron = require('node-cron');
const {updateCostOverviews} = require('./modules/costs');
const {sendRecruitNotifications} = require('./modules/scheduler');
const {reportError} = require('./modules/errors');
const {sequelize} = require('./models');

const eventsPath = path.join(__dirname, 'events');
for (const file of fs.readdirSync(eventsPath).filter(file => file.endsWith('.js'))) {
    const event = require(path.join(eventsPath, file));
    const handle = (...args) => event.execute(...args).catch(error => reportError(`Failed to handle ${event.name}`, error));
    if (event.once) client.once(event.name, handle);
    else client.on(event.name, handle);
}
client.on(Events.Error, error => reportError('Discord client error', error));
client.on(Events.ShardError, error => reportError('Discord connection error', error));

client.once(Events.ClientReady, () => {
    const notifyRecruits = () => sendRecruitNotifications(client).catch(error => reportError('Recruit notifications failed', error));
    notifyRecruits();
    cron.schedule('0 * * * *', notifyRecruits, {noOverlap: true});
    cron.schedule('*/15 * * * *', () => updateCostOverviews(client)
        .catch(error => reportError('Cost overview update failed', error)), {noOverlap: true});
});

async function start() {
    const tables = await sequelize.getQueryInterface().showAllTables();
    for (const model of Object.values(sequelize.models)) {
        if (!tables.includes(model.tableName)) {
            console.error(`Missing table ${model.tableName}. Check the database and applied migrations.`);
            process.exitCode = 1;
            return;
        }
    }
    await client.login(token);
}

module.exports = start().catch(error => {
    reportError('Sourcebot startup failed', error);
    process.exitCode = 1;
});
