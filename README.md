# Sourcebot

Sourcebot runs in one Discord server with Guilds, GuildVoiceStates, GuildModeration and GuildMessages. All three privileged intents can stay off.

## Access

| Action | Who can use it |
| --- | --- |
| `/costs`, `/contributions`, `/role-notification`, `/vc generate` | Discord administrators |
| `/recruits list` | The configured clan admin role and Discord administrators |
| `/vc rename` and `/vc limit` | The current channel owner |
| `/vc claim` | Someone in a generated channel after the owner leaves |

Command responses are private. Public cost overviews, recruitment alerts and welcome announcements still go to their intended channels. Role notification JSON accepts text in `content` and an array of `embeds`. Attachments and other message options are disabled.

The bot checks the configured server and permissions on every command. Discord also hides administrator-only commands by default. The shared `/vc` command stays visible because it includes member actions.

## Installation and updates

Use Node.js 22.13 or newer. Run commands from the project directory.

1. Run `npm ci`. On Linux systems too old for the prebuilt SQLite binary, install the compiler prerequisites and use `npm_config_build_from_source=true npm ci`.
2. Copy `config.example.json` to `config.json`. Set the application, guild, role, channel and music bot IDs as strings. Use `null` for `timeoutRoleId` to disable the trigger.
3. Set `DISCORD_TOKEN` and `OPENAI_API_KEY` through the process environment or a private `.env` file based on `.env.example`. The process environment takes precedence. Remove credentials and obsolete settings from the old JSON file. Keep the environment file and database readable only by the service user.
4. Copy `config/config.example.json` to `config/config.json` and set `storage` for each environment. For an existing installation, point it at the existing database. Back up the database before changing paths. For a new installation, run `npx sequelize-cli db:migrate --env production`.
5. Run `npm test` and `npm audit`. Tests use simulated Discord calls and a temporary SQLite database.
6. Run `NODE_ENV=production npm run deploy-commands` when the slash command list or permissions change. This replaces the application's global commands.
7. Restart the existing service or run `NODE_ENV=production npm start`. Run only one instance. Startup checks settings and required tables before logging in.

## Discord setup

- Grant **View Audit Log** for recruitment and role notifications. Enable **Manage Roles** and **Moderate Members** only if using the timeout trigger. Set the bot role above the trigger role and members it needs to moderate.
- Grant access to the configured text channels, including **Send Messages**, **Embed Links**, **Read Message History** and **Create Public Threads** where needed. Voice channel management uses **Manage Channels**, **Connect** and **Move Members**.
- Enable built-in join messages in a system channel Sourcebot can view. The AI welcome goes to `newDiscordMemberChannelId`.
- Check startup logs for missing permissions. The bot reacts to live audit log entries and does not replay missed assignments or welcomes. Expiry checks refresh individual recruits before notifying admins.

Lineups, inactivity reports, admin polls and signups are archived in `disabled/`. Seeding controls have been removed. Historical database tables and migrations are preserved.
