// A tool that says FAIL or WRONG anywhere also ends with an error, so nobody has to read everything to notice.
let hasFailed = false;
const log = console.log;
console.log = (...all: unknown[]) => {
  if (all.some((x) => typeof x === 'string' && /^\s*(FAIL|WRONG)\b/m.test(x))) hasFailed = true;
  log(...all);
};
process.on('exit', () => { if (hasFailed) process.exitCode ||= 1; });
