import { createLogger, format, transports } from 'winston';
import 'winston-daily-rotate-file';
const { combine, timestamp, printf, colorize } = format;

const logPath = process.env.APPLICATION_LOG_PATH ? process.env.APPLICATION_LOG_PATH : null;

const transport = new transports.DailyRotateFile({
    filename: logPath ? `${logPath}/app-%DATE%.log` : "logs/app.log",  // %DATE% gets replaced
    datePattern: 'YYYY-MM-DD',        // daily logs
});

// Define a custom log format
console.log({ logPath });
const logFormat = printf(({ level, message, timestamp }) => {
    try {
        if (typeof message != 'string') message = JSON.stringify(message);
    } catch (error: any) {
    } finally {
        return `${timestamp} [${level}]: ${message}`;
    }
});

const logger = createLogger({
    level: 'info', // Log only if info level or higher
    format: combine(
        colorize(), // Colorize the output
        timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }), // Add timestamp to each log
        logFormat // Use the custom log format
    ),
    transports: [
        new transports.Console(), // Output logs to the console
        transport, // Output logs to a daily rotating file
    ],
});

// Export the logger instance
export default logger;
