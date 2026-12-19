# Sourcebot

Sourcebot uses the standard Discord gateway intents Guilds, GuildVoiceStates, GuildModeration and GuildMessages. All three privileged intents can stay off.

## Discord setup

- Grant **View Audit Log** for recruitment, role DMs, announcements and the timeout role. Keep **Manage Roles** and **Moderate Members** for the timeout action. The bot's role must be high enough to remove the trigger role and moderate the target.
- Enable the server's built-in welcome messages in a system channel Sourcebot can view. The AI welcome goes to `newDiscordMemberChannelId`. If both channels are the same, members see the Discord message followed by the bot's welcome.
- Check the startup logs for missing permissions. The bot reacts to live role changes recorded in the audit log. It does not replay missed assignments or welcomes after a restart. Recruit expiry checks refresh individual members before alerting admins.

## Updating an existing installation

Keep the existing private `config.json`, `config/config.json`, database and environment. No schema change is required. Update the whole checkout, including moved files. The bot loads every JavaScript file under the active commands, buttons and events directories.

1. Run `npm ci` if dependencies need installing. Run `npm test` to exercise the loaders and handlers with simulated Discord calls and a temporary SQLite database.
2. Run `npm run deploy-commands` when the slash command list changes. This replaces the application's global commands with the active commands in this checkout.
3. Restart the existing service, or use `npm start` for a foreground process. Run only one instance.

Lineups, inactivity reports, admin polls and signups are archived in `disabled/`. Their historical database tables remain intact. Signup reminders and cleanup jobs are off. Old buttons respond privately that the feature is unavailable.
