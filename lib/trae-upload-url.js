import { isIP } from 'node:net';
/** Build a safe HTTPS object-storage URL without accepting credentials, odd hosts or path traversal. */
export function traeUploadUrl(host, uri) {
    try {
        const absolute = /^https:\/\//i.test(uri);
        const base = absolute ? '' : /^(?:https:\/\/)?([a-z0-9.-]+(?::443)?)\/?$/i.exec(host)?.[1];
        if (!absolute && (!base || /^[a-z][\w+.-]*:/i.test(uri))) throw new Error();
        const target = absolute ? uri : 'https://' + base + '/' + uri.replace(/^\//, '');
        if (/[\s\x00-\x1f\x7f\\#]/u.test(target)) throw new Error();
        const path = /^https:\/\/[a-z0-9.-]+(?::443)?(\/[^?]*)/i.exec(target)?.[1];
        if (!path) throw new Error();
        for (const segment of path.slice(1).split('/')) {
            const part = decodeURIComponent(segment);
            if (!part || part === '.' || part === '..' || /[/\\\x00-\x1f\x7f]|%(?:25|2e|2f|5c)/i.test(part)) throw new Error();
        }
        const url = new URL(target);
        const name = url.hostname;
        if (url.protocol !== 'https:' || url.port || url.username || url.password || isIP(name) || name.length > 253 || !name.includes('.') || /\.(?:localhost|local|localdomain|internal|lan|home|corp|test|invalid|onion|arpa|example)$/.test(name) || name.split('.').some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) throw new Error();
        return url.href;
    } catch {}
    throw new Error('trae: untrusted image upload URL');
}
