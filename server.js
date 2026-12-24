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
  socket.on('createRoom', () => {
    const code = makeCode();
    rooms[code] = {
      players: { [socket.id]: { x: 18, y: 0, z: 18, rotY: 0 } },
      seed: Math.floor(Math.random() * 1e9),
      destroyed: []  // индексы удалённых мишеней
    };
    socket.join(code);
    socket.emit('roomCreated', {
      code,
      players: rooms[code].players,
      seed: rooms[code].seed,
      destroyed: rooms[code].destroyed
    });
  });

  socket.on('joinRoom', ({ code }) => {
    code = (code || '').toUpperCase().trim();
    const room = rooms[code];
    if (!room) { socket.emit('errorMsg', 'Комната не найдена'); return; }
    if (Object.keys(room.players).length >= 4) { socket.emit('errorMsg', 'Комната полна'); return; }
    room.players[socket.id] = { x: 16, y: 0, z: 18, rotY: 0 };
    socket.join(code);
    socket.emit('roomJoined', {
      code,
      players: room.players,
      seed: room.seed,
      destroyed: room.destroyed
    });
    socket.to(code).emit('playerJoined', { id: socket.id, player: room.players[socket.id] });
  });

  socket.on('move', ({ code, x, z, rotY }) => {
    const room = rooms[code];
    if (!room || !room.players[socket.id]) return;
    room.players[socket.id].x = x;
    room.players[socket.id].z = z;
    room.players[socket.id].rotY = rotY;
    socket.to(code).emit('playerMoved', { id: socket.id, x, z, rotY });
  });

  socket.on('throwBomb', ({ code, x, y, z, vx, vy, vz, size, kindIndex, t }) => {
    const room = rooms[code];
    if (!room) return;
    socket.to(code).emit('bombThrown', { x, y, z, vx, vy, vz, size, kindIndex, t });
  });

  socket.on('bombExploded', ({ code, x, y, z, size, destroyedIndices }) => {
    const room = rooms[code];
    if (!room) return;
    if (destroyedIndices) {
      destroyedIndices.forEach(i => {
        if (!room.destroyed.includes(i)) room.destroyed.push(i);
      });
    }
    socket.to(code).emit('bombExploded', { x, y, z, size, destroyedIndices });
  });

  socket.on('policeCalled', ({ code, x, z }) => {
    const room = rooms[code];
    if (!room) return;
    socket.to(code).emit('policeCalled', { x, z });
  });

  socket.on('targetDestroyed', ({ code, index }) => {
    const room = rooms[code];
    if (!room) return;
    if (!room.destroyed.includes(index)) room.destroyed.push(index);
    socket.to(code).emit('targetDestroyed', { index });
  });

  socket.on('disconnect', () => {
    for (const code in rooms) {
      const room = rooms[code];
      if (room.players[socket.id]) {
        delete room.players[socket.id];
        io.to(code).emit('playerLeft', socket.id);
        if (Object.keys(room.players).length === 0) delete rooms[code];
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log('Сервер запущен на порту ' + PORT));
