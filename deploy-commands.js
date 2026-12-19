const {REST, Routes} = require('discord.js');
const {clientId, token} = require('./config');
const {commands} = require('./modules/commands');
const {reportError} = require('./modules/errors');

const rest = new REST({version: '10'}).setToken(token);
rest.put(Routes.applicationCommands(clientId), {body: commands.map(command => command.data.toJSON())})
    .then(() => console.log('Successfully registered application commands.'))
    .catch(error => {
        reportError('Could not register application commands', error);
        process.exitCode = 1;
    });
