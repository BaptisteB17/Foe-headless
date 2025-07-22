import chalk from 'chalk';
export const log  = (...a) => console.log(chalk.green('[LOG]'), ...a);
export const warn = (...a) => console.warn(chalk.yellow('[WARN]'), ...a);
export const err  = (...a) => console.error(chalk.red('[ERR]'), ...a);
