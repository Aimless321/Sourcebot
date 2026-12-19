module.exports = {
    name: 'shardDisconnect',
    async execute(event, shardId) {
        // discord.js handles recoverable disconnects and retries itself.
        console.error(`Discord shard ${shardId} disconnected with code ${event.code}`);
    },
};
