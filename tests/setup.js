import { preparePrototype } from '../scripts/prototype.mjs';

export default async function setup() {
  const server = await preparePrototype({ testing: true, serve: true });
  return () => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}
