const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIO(server);

const PORT = process.env.PORT || 3000;

// Serve static files from public directory
app.use(express.static('public'));

// Game state storage
const games = new Map(); // Map of gameCode -> gameState
const playerSockets = new Map(); // Map of socketId -> {gameCode, playerId}

// Generate random 6-character code
function generateGameCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Exclude similar characters
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// Generate random color for player
function generatePlayerColor() {
  const colors = [
    '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A',
    '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E2',
    '#F8B195', '#C06C84'
  ];
  return colors[Math.floor(Math.random() * colors.length)];
}

// Generate random stage
function generateStage() {
  const platforms = [];
  const stageWidth = 1200;
  const stageHeight = 800;

  // Add ground platform
  platforms.push({
    x: 0,
    y: stageHeight - 50,
    width: stageWidth,
    height: 50,
    type: 'normal'
  });

  // Add random platforms (15-25 platforms)
  const platformCount = Math.floor(Math.random() * 11) + 15;

  for (let i = 0; i < platformCount; i++) {
    const width = Math.floor(Math.random() * 150) + 100;
    const height = 20;
    const x = Math.floor(Math.random() * (stageWidth - width - 100)) + 50;
    const y = Math.floor(Math.random() * (stageHeight - 200)) + 100;

    // 10% chance for special platform
    const type = Math.random() < 0.1 ? ['speed', 'jump', 'invincible'][Math.floor(Math.random() * 3)] : 'normal';

    platforms.push({ x, y, width, height, type });
  }

  return {
    width: stageWidth,
    height: stageHeight,
    platforms,
    boundaries: {
      left: 0,
      right: stageWidth,
      top: 0,
      bottom: stageHeight
    }
  };
}

// Create new game
function createGame() {
  let code;
  do {
    code = generateGameCode();
  } while (games.has(code));

  const game = {
    code,
    host: null,
    players: [],
    stage: generateStage(),
    state: 'lobby', // lobby, playing, ended
    taggedPlayer: null,
    timers: {}, // playerId -> remainingTime (in seconds)
    startTime: null,
    winner: null
  };

  games.set(code, game);
  return game;
}

// Socket.io connection handling
io.on('connection', (socket) => {
  console.log('New client connected:', socket.id);

  // Create game (host)
  socket.on('createGame', (playerName, callback) => {
    const game = createGame();
    const playerId = socket.id;

    const player = {
      id: playerId,
      name: playerName || 'Player',
      color: generatePlayerColor(),
      x: 100,
      y: 100,
      vx: 0,
      vy: 0,
      width: 40,
      height: 40,
      isTagged: false,
      speedBoost: 1,
      jumpBoost: 1,
      invincible: false,
      invincibleUntil: 0
    };

    game.host = playerId;
    game.players.push(player);
    game.timers[playerId] = 30; // 30 seconds per player

    playerSockets.set(socket.id, { gameCode: game.code, playerId });
    socket.join(game.code);

    callback({ success: true, gameCode: game.code, playerId });

    // Send updated lobby info
    io.to(game.code).emit('lobbyUpdate', {
      players: game.players.map(p => ({ id: p.id, name: p.name, color: p.color })),
      host: game.host
    });
  });

  // Join game
  socket.on('joinGame', (gameCode, playerName, callback) => {
    const game = games.get(gameCode);

    if (!game) {
      callback({ success: false, error: 'Game not found' });
      return;
    }

    if (game.state !== 'lobby') {
      callback({ success: false, error: 'Game already started' });
      return;
    }

    if (game.players.length >= 10) {
      callback({ success: false, error: 'Game is full' });
      return;
    }

    const playerId = socket.id;
    const player = {
      id: playerId,
      name: playerName || 'Player',
      color: generatePlayerColor(),
      x: 100 + game.players.length * 80,
      y: 100,
      vx: 0,
      vy: 0,
      width: 40,
      height: 40,
      isTagged: false,
      speedBoost: 1,
      jumpBoost: 1,
      invincible: false,
      invincibleUntil: 0
    };

    game.players.push(player);
    game.timers[playerId] = 30; // 30 seconds per player

    playerSockets.set(socket.id, { gameCode: game.code, playerId });
    socket.join(game.code);

    callback({ success: true, gameCode: game.code, playerId });

    // Send updated lobby info
    io.to(game.code).emit('lobbyUpdate', {
      players: game.players.map(p => ({ id: p.id, name: p.name, color: p.color })),
      host: game.host
    });
  });

  // Start game (host only)
  socket.on('startGame', (callback) => {
    const playerData = playerSockets.get(socket.id);
    if (!playerData) {
      callback({ success: false, error: 'Not in a game' });
      return;
    }

    const game = games.get(playerData.gameCode);
    if (!game) {
      callback({ success: false, error: 'Game not found' });
      return;
    }

    if (game.host !== socket.id) {
      callback({ success: false, error: 'Only host can start game' });
      return;
    }

    if (game.players.length < 2) {
      callback({ success: false, error: 'Need at least 2 players' });
      return;
    }

    // Start the game
    game.state = 'playing';
    game.startTime = Date.now();

    // Random player starts as "it"
    const randomIndex = Math.floor(Math.random() * game.players.length);
    game.players[randomIndex].isTagged = true;
    game.players[randomIndex].speedBoost = 1.3;
    game.taggedPlayer = game.players[randomIndex].id;

    callback({ success: true });

    // Send game start to all players
    io.to(game.code).emit('gameStart', {
      stage: game.stage,
      players: game.players,
      taggedPlayer: game.taggedPlayer,
      timers: game.timers
    });
  });

  // Player movement
  socket.on('playerMove', (movement) => {
    const playerData = playerSockets.get(socket.id);
    if (!playerData) return;

    const game = games.get(playerData.gameCode);
    if (!game || game.state !== 'playing') return;

    const player = game.players.find(p => p.id === playerData.playerId);
    if (!player) return;

    // Update player position based on movement
    player.x = movement.x;
    player.y = movement.y;
    player.vx = movement.vx;
    player.vy = movement.vy;

    // Broadcast to all players in game
    socket.to(game.code).emit('playerMoved', {
      playerId: player.id,
      x: player.x,
      y: player.y,
      vx: player.vx,
      vy: player.vy
    });
  });

  // Tag event
  socket.on('playerTagged', (taggedPlayerId) => {
    const playerData = playerSockets.get(socket.id);
    if (!playerData) return;

    const game = games.get(playerData.gameCode);
    if (!game || game.state !== 'playing') return;

    const tagger = game.players.find(p => p.id === playerData.playerId);
    const tagged = game.players.find(p => p.id === taggedPlayerId);

    if (!tagger || !tagged) return;
    if (!tagger.isTagged) return; // Only tagged player can tag others
    if (tagged.invincible) return; // Can't tag invincible players

    // Transfer tag
    tagger.isTagged = false;
    tagger.speedBoost = 1;
    tagged.isTagged = true;
    tagged.speedBoost = 1.3;
    tagged.invincible = true;
    tagged.invincibleUntil = Date.now() + 2000; // 2 seconds invincibility

    game.taggedPlayer = taggedPlayerId;

    // Broadcast tag event
    io.to(game.code).emit('tagOccurred', {
      tagger: tagger.id,
      tagged: tagged.id,
      newTaggedPlayer: taggedPlayerId
    });
  });

  // Platform ability triggered
  socket.on('platformAbility', (abilityType) => {
    const playerData = playerSockets.get(socket.id);
    if (!playerData) return;

    const game = games.get(playerData.gameCode);
    if (!game || game.state !== 'playing') return;

    const player = game.players.find(p => p.id === playerData.playerId);
    if (!player) return;

    // Apply ability
    if (abilityType === 'speed') {
      player.speedBoost = Math.max(player.speedBoost, 1.5);
      setTimeout(() => {
        if (player.speedBoost === 1.5 && !player.isTagged) {
          player.speedBoost = 1;
        }
      }, 5000);
    } else if (abilityType === 'jump') {
      player.jumpBoost = 1.5;
      setTimeout(() => {
        player.jumpBoost = 1;
      }, 5000);
    } else if (abilityType === 'invincible') {
      player.invincible = true;
      player.invincibleUntil = Date.now() + 3000;
    }

    io.to(game.code).emit('abilityActivated', {
      playerId: player.id,
      abilityType
    });
  });

  // Disconnect
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);

    const playerData = playerSockets.get(socket.id);
    if (playerData) {
      const game = games.get(playerData.gameCode);
      if (game) {
        // Remove player from game
        game.players = game.players.filter(p => p.id !== socket.id);

        // If host left, assign new host or delete game
        if (game.host === socket.id) {
          if (game.players.length > 0) {
            game.host = game.players[0].id;
          } else {
            games.delete(playerData.gameCode);
            playerSockets.delete(socket.id);
            return;
          }
        }

        // If tagged player left, tag someone else
        if (game.taggedPlayer === socket.id && game.players.length > 0) {
          const randomPlayer = game.players[Math.floor(Math.random() * game.players.length)];
          randomPlayer.isTagged = true;
          randomPlayer.speedBoost = 1.3;
          game.taggedPlayer = randomPlayer.id;
        }

        // Notify remaining players
        io.to(game.code).emit('playerLeft', {
          playerId: socket.id,
          players: game.players.map(p => ({ id: p.id, name: p.name, color: p.color })),
          host: game.host,
          taggedPlayer: game.taggedPlayer
        });

        // End game if less than 2 players
        if (game.state === 'playing' && game.players.length < 2) {
          game.state = 'ended';
          io.to(game.code).emit('gameEnded', {
            reason: 'Not enough players',
            winner: game.players[0]?.id
          });
        }
      }

      playerSockets.delete(socket.id);
    }
  });
});

// Game loop - update timers
setInterval(() => {
  games.forEach((game) => {
    if (game.state === 'playing' && game.taggedPlayer) {
      // Decrease tagged player's timer
      game.timers[game.taggedPlayer] -= 0.1;

      // Check for invincibility timeout
      const taggedPlayer = game.players.find(p => p.id === game.taggedPlayer);
      if (taggedPlayer && taggedPlayer.invincible && Date.now() > taggedPlayer.invincibleUntil) {
        taggedPlayer.invincible = false;
      }

      // Broadcast timer update
      io.to(game.code).emit('timerUpdate', {
        timers: game.timers,
        taggedPlayer: game.taggedPlayer
      });

      // Check if tagged player's timer ran out
      if (game.timers[game.taggedPlayer] <= 0) {
        game.state = 'ended';
        game.winner = game.players.find(p => p.id !== game.taggedPlayer)?.id;

        io.to(game.code).emit('gameEnded', {
          reason: 'Timer ran out',
          loser: game.taggedPlayer,
          winner: game.winner
        });
      }
    }
  });
}, 100); // Update every 100ms

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
