const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static('public'));

const rooms = {};

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms[code] ? makeCode() : code;
}

io.on('connection', (socket) => {
  console.log('Подключился:', socket.id);

  socket.on('createRoom', () => {
    const code = makeCode();
    rooms[code] = {
      players: {
        [socket.id]: { x: 18, y: 0, z: 18, rotY: 0, kind: 0 }
      },
      score: 0,
      seed: Math.floor(Math.random() * 1e9)
    };
    socket.join(code);
    socket.emit('roomCreated', {
      code,
      players: rooms[code].players,
      score: 0,
      seed: rooms[code].seed
    });
    console.log('Комната создана:', code, 'seed:', rooms[code].seed);
  });

  socket.on('joinRoom', ({ code }) => {
    code = (code || '').toUpperCase().trim();
    const room = rooms[code];
    if (!room) { socket.emit('errorMsg', 'Комната не найдена'); return; }
    if (Object.keys(room.players).length >= 4) { socket.emit('errorMsg', 'Комната полна'); return; }

    room.players[socket.id] = { x: 16, y: 0, z: 18, rotY: 0, kind: 0 };
    socket.join(code);
    socket.emit('roomJoined', {
      code,
      players: room.players,
      score: room.score,
      seed: room.seed
    });
    socket.to(code).emit('playerJoined', { id: socket.id, player: room.players[socket.id] });
    console.log('Вошёл в', code);
  });

  socket.on('move', ({ code, x, z, rotY, kind }) => {
    const room = rooms[code];
    if (!room || !room.players[socket.id]) return;
    const p = room.players[socket.id];
    p.x = x; p.z = z; p.rotY = rotY; p.kind = kind;
    socket.to(code).emit('playerMoved', { id: socket.id, x, z, rotY, kind });
  });

  socket.on('targetDestroyed', ({ code, index }) => {
    const room = rooms[code];
    if (!room) return;
    room.score += 1;
    socket.to(code).emit('targetDestroyed', { index, score: room.score });
    socket.emit('scoreUpdate', { score: room.score });
  });

  socket.on('disconnect', () => {
    for (const code in rooms) {
      const room = rooms[code];
      if (room.players[socket.id]) {
        delete room.players[socket.id];
        io.to(code).emit('playerLeft', socket.id);
        if (Object.keys(room.players).length === 0) {
          delete rooms[code];
          console.log('Комната удалена:', code);
        }
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log('Сервер запущен на порту ' + PORT));