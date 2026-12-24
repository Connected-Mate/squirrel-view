// Serve a project subdirectory and support media range requests, like Pages.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import serve from 'serve-handler';

const prefix = '/squirrel-view/';
const docs = fileURLToPath(new URL('../docs/', import.meta.url));

export async function serveSite(port = 0) {
  const server = createServer((request, response) => {
    if (request.url === '/' || request.url === prefix.slice(0, -1)) {
      response.writeHead(302, { Location: prefix }).end();
    } else if (request.url.startsWith(prefix)) {
      request.url = request.url.slice(prefix.length - 1);
      return serve(request, response, { public: docs, directoryListing: false });
    } else {
      response.writeHead(404).end();
    }
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port + prefix,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = await serveSite(Number(process.env.PORT ?? 8000));
  console.log(site.url);
}
