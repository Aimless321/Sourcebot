// API errors can include the full request, webhook tokens and message bodies.
function reportError(context, error) {
    const details = [error?.name, error?.code, error?.status, error?.cause?.code]
        .filter(value => value != null && /^[\w.-]{1,60}$/.test(String(value)));
    console.error(context, ...details);
}

module.exports = {reportError};
