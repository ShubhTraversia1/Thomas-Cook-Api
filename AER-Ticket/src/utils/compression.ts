import compression from 'compression';
import { Request, Response } from 'express';

const compressionConfig = { filter: shouldCompress };
function shouldCompress(req: Request, res: Response) {
    const encoding = req.headers['accept-encoding'] ?? "";
    if (!encoding.includes("gzip")) {
        console.log("does not accept gzip encoding");
        return false;
    }
    return compression.filter(req, res);
}

export function enableGZipCompression(app: any) {
    app.use(compression(compressionConfig));
    console.log("gzip compression enabled");
}
