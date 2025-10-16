const clients = new Set();

function addClient(res) {
  clients.add(res);
}
function removeClient(res) {
  clients.delete(res);
}
function broadcast(event, payload) {
  const data = JSON.stringify(payload);
  for (const res of clients) {
    res.write("event: ${event}\ndata: ${data}\n\n");
  }
}

module.exports = { addClient, removeClient, broadcast };
