const fs = require('node:fs');
const path = require('node:path');
const {Collection} = require('discord.js');
const {token} = require('./config.json');
//require('better-logging')(console);
const client = require('./client');
const cron = require("node-cron");
const {updateCostOverviews} = require("./modules/costs");
const {sendRecruitNotifications} = require("./modules/scheduler");

client.commands = new Collection();
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

for (const file of commandFiles) {
    const filePath = path.join(commandsPath, file);
    const command = require(filePath);
    // Set a new item in the Collection
    // With the key as the command name and the value as the exported module
    client.commands.set(command.data.name, command);
}

client.buttons = new Collection();
const buttonsPath = path.join(__dirname, 'buttons');
const buttonFolders = fs.readdirSync(buttonsPath).filter(file => file.endsWith('.js'));

for (const file of buttonFolders) {
    const filePath = path.join(buttonsPath, file);
    const button = require(filePath);

    if (!Array.isArray(button.name)) {
        client.buttons.set(button.name, button);
        continue;
    }

    button.name.forEach(name => client.buttons.set(name, button));
}

const eventsPath = path.join(__dirname, 'events');
const eventFiles = fs.readdirSync(eventsPath).filter(file => file.endsWith('.js'));

for (const file of eventFiles) {
    const filePath = path.join(eventsPath, file);
    const event = require(filePath);
    const handle = (...args) => event.execute(...args).catch(error => {
        console.error(`Failed to handle ${event.name}`, error);
    });
    if (event.once) client.once(event.name, handle);
    else client.on(event.name, handle);
}

client.once('ready', () => {
    const notifyRecruits = () => sendRecruitNotifications(client).catch(console.error);
    notifyRecruits();
    cron.schedule('0 * * * *', notifyRecruits);
    cron.schedule('*/15 * * * *', () => updateCostOverviews(client).catch(console.error));
});

client.login(token).catch(error => {
    console.error('Discord login failed', error);
    process.exitCode = 1;
});
