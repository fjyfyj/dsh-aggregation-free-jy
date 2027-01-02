/** Extract only TRAE business error code/message from a structured envelope. */
export function traeErrorFields(row) {
    const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
    const metadata = object(row?.ResponseMetadata);
    const sources = [object(metadata?.Error), object(row?.error), object(row)].filter(Boolean);
    const numeric = (value) => {
        const parsed = typeof value === 'string' && /^-?\d+$/.test(value.trim()) ? Number(value) : value;
        return typeof parsed === 'number' && Number.isSafeInteger(parsed) ? parsed : undefined;
    };
    const codes = sources.flatMap((source) => [source.code, source.Code]).map(numeric).filter((code) => code !== undefined && code !== 0);
    const code = [1005, 4008, 4011].find((value) => codes.includes(value)) ?? codes[0];
    const messages = sources.flatMap((source) => [source.message, source.msg, source.Message, source.error]).filter((value) => typeof value === 'string' && value.trim().length > 0);
    return { code, message: [...new Set(messages)].join(', ') || undefined };
}
