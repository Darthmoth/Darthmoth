// Game client code
const socket = io();

// Game state
let gameState = {
  screen: 'mainMenu',
  gameCode: null,
  playerId: null,
  playerName: '',
  isHost: false,
  players: [],
  stage: null,
  timers: {},
  taggedPlayer: null,
  localPlayer: null
};

// Canvas and rendering
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Physics constants
const GRAVITY = 0.8;
const MOVE_SPEED = 5;
const JUMP_FORCE = 15;
const FRICTION = 0.85;

// Input state
const keys = {};
let touchControls = {
  left: false,
  right: false,
  jump: false
};

// ==================== SCREEN MANAGEMENT ====================

function showScreen(screenName) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenName).classList.add('active');
  gameState.screen = screenName;

  if (screenName === 'gameScreen') {
    resizeCanvas();
    startGameLoop();
  }
}

function showError(message) {
  const errorEl = document.getElementById('errorMessage');
  errorEl.textContent = message;
  setTimeout(() => {
    errorEl.textContent = '';
  }, 3000);
}

// ==================== MAIN MENU ====================

document.getElementById('createGameBtn').addEventListener('click', () => {
  const playerName = document.getElementById('playerName').value.trim() || 'Player';
  gameState.playerName = playerName;

  socket.emit('createGame', playerName, (response) => {
    if (response.success) {
      gameState.gameCode = response.gameCode;
      gameState.playerId = response.playerId;
      gameState.isHost = true;
      showLobby();
    } else {
      showError(response.error || 'Failed to create game');
    }
  });
});

document.getElementById('joinGameBtn').addEventListener('click', () => {
  const gameCode = document.getElementById('gameCodeInput').value.trim().toUpperCase();
  const playerName = document.getElementById('playerName').value.trim() || 'Player';

  if (!gameCode) {
    showError('Please enter a game code');
    return;
  }

  gameState.playerName = playerName;

  socket.emit('joinGame', gameCode, playerName, (response) => {
    if (response.success) {
      gameState.gameCode = response.gameCode;
      gameState.playerId = response.playerId;
      gameState.isHost = false;
      showLobby();
    } else {
      showError(response.error || 'Failed to join game');
    }
  });
});

// ==================== LOBBY ====================

function showLobby() {
  showScreen('lobbyScreen');
  document.getElementById('lobbyGameCode').textContent = gameState.gameCode;

  if (gameState.isHost) {
    document.getElementById('startGameBtn').style.display = 'block';
  }
}

function updateLobby(data) {
  gameState.players = data.players;

  const playerCount = document.getElementById('playerCount');
  const playerListContainer = document.getElementById('playerListContainer');

  playerCount.textContent = data.players.length;
  playerListContainer.innerHTML = '';

  data.players.forEach(player => {
    const playerItem = document.createElement('div');
    playerItem.className = 'player-item';

    const colorBox = document.createElement('div');
    colorBox.className = 'player-color';
    colorBox.style.backgroundColor = player.color;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'player-name';
    nameSpan.textContent = player.name;

    playerItem.appendChild(colorBox);
    playerItem.appendChild(nameSpan);

    if (player.id === data.host) {
      const hostBadge = document.createElement('span');
      hostBadge.className = 'host-badge';
      hostBadge.textContent = 'HOST';
      playerItem.appendChild(hostBadge);
    }

    playerListContainer.appendChild(playerItem);
  });
}

document.getElementById('startGameBtn').addEventListener('click', () => {
  socket.emit('startGame', (response) => {
    if (!response.success) {
      showError(response.error || 'Failed to start game');
    }
  });
});

document.getElementById('leaveLobbyBtn').addEventListener('click', () => {
  location.reload();
});

// ==================== GAME LOGIC ====================

function resizeCanvas() {
  const maxWidth = window.innerWidth;
  const maxHeight = window.innerHeight - (isMobile() ? 150 : 0);

  if (gameState.stage) {
    const scale = Math.min(maxWidth / gameState.stage.width, maxHeight / gameState.stage.height, 1);
    canvas.width = gameState.stage.width * scale;
    canvas.height = gameState.stage.height * scale;
  } else {
    canvas.width = Math.min(1200, maxWidth);
    canvas.height = Math.min(800, maxHeight);
  }
}

function isMobile() {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

let gameLoopRunning = false;

function startGameLoop() {
  if (gameLoopRunning) return;
  gameLoopRunning = true;
  requestAnimationFrame(gameLoop);
}

function gameLoop() {
  if (gameState.screen !== 'gameScreen') {
    gameLoopRunning = false;
    return;
  }

  updateLocalPlayer();
  updateOtherPlayers();
  render();

  requestAnimationFrame(gameLoop);
}

function updateLocalPlayer() {
  if (!gameState.localPlayer || !gameState.stage) return;

  const player = gameState.localPlayer;

  // Apply gravity
  player.vy += GRAVITY;

  // Handle input
  let moveX = 0;
  if (keys['ArrowLeft'] || keys['a'] || keys['A'] || touchControls.left) {
    moveX = -1;
  }
  if (keys['ArrowRight'] || keys['d'] || keys['D'] || touchControls.right) {
    moveX = 1;
  }

  // Apply movement with speed boost
  const speed = MOVE_SPEED * player.speedBoost;
  player.vx += moveX * speed * 0.3;
  player.vx *= FRICTION;

  // Jump
  if ((keys['ArrowUp'] || keys['w'] || keys['W'] || keys[' '] || touchControls.jump) && player.onGround) {
    player.vy = -JUMP_FORCE * player.jumpBoost;
    player.onGround = false;
  }

  // Update position
  player.x += player.vx;
  player.y += player.vy;

  // Check platform collisions
  player.onGround = false;
  gameState.stage.platforms.forEach(platform => {
    if (checkPlatformCollision(player, platform)) {
      // Land on platform
      if (player.vy > 0 && player.y + player.height - player.vy <= platform.y) {
        player.y = platform.y - player.height;
        player.vy = 0;
        player.onGround = true;

        // Trigger platform ability
        if (platform.type !== 'normal' && !platform.triggered) {
          platform.triggered = true;
          socket.emit('platformAbility', platform.type);
          setTimeout(() => {
            platform.triggered = false;
          }, 1000);
        }
      }
    }
  });

  // Boundary collision
  if (player.x < 0) player.x = 0;
  if (player.x + player.width > gameState.stage.width) {
    player.x = gameState.stage.width - player.width;
  }
  if (player.y + player.height > gameState.stage.height) {
    player.y = gameState.stage.height - player.height;
    player.vy = 0;
    player.onGround = true;
  }

  // Check invincibility timeout
  if (player.invincible && Date.now() > player.invincibleUntil) {
    player.invincible = false;
  }

  // Check tag collisions (only if we're tagged)
  if (player.isTagged && !player.invincible) {
    gameState.players.forEach(otherPlayer => {
      if (otherPlayer.id !== player.id && !otherPlayer.invincible) {
        if (checkPlayerCollision(player, otherPlayer)) {
          socket.emit('playerTagged', otherPlayer.id);
        }
      }
    });
  }

  // Send position update to server
  socket.emit('playerMove', {
    x: player.x,
    y: player.y,
    vx: player.vx,
    vy: player.vy
  });

  // Reset touch jump (only jump once per tap)
  touchControls.jump = false;
}

function updateOtherPlayers() {
  // Update invincibility for other players
  gameState.players.forEach(player => {
    if (player.id !== gameState.playerId) {
      if (player.invincible && Date.now() > player.invincibleUntil) {
        player.invincible = false;
      }
    }
  });
}

function checkPlatformCollision(player, platform) {
  return player.x < platform.x + platform.width &&
         player.x + player.width > platform.x &&
         player.y < platform.y + platform.height &&
         player.y + player.height > platform.y;
}

function checkPlayerCollision(player1, player2) {
  return player1.x < player2.x + player2.width &&
         player1.x + player1.width > player2.x &&
         player1.y < player2.y + player2.height &&
         player1.y + player1.height > player2.y;
}

// ==================== RENDERING ====================

function render() {
  if (!gameState.stage) return;

  // Clear canvas
  ctx.fillStyle = '#2c3e50';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const scale = canvas.width / gameState.stage.width;

  // Draw platforms
  gameState.stage.platforms.forEach(platform => {
    if (platform.type === 'normal') {
      ctx.fillStyle = '#34495e';
    } else if (platform.type === 'speed') {
      ctx.fillStyle = '#3498db';
    } else if (platform.type === 'jump') {
      ctx.fillStyle = '#2ecc71';
    } else if (platform.type === 'invincible') {
      ctx.fillStyle = '#f39c12';
    }

    ctx.fillRect(
      platform.x * scale,
      platform.y * scale,
      platform.width * scale,
      platform.height * scale
    );

    // Draw platform type indicator
    if (platform.type !== 'normal') {
      ctx.fillStyle = 'white';
      ctx.font = `${12 * scale}px Arial`;
      ctx.textAlign = 'center';
      const text = platform.type === 'speed' ? 'S' : platform.type === 'jump' ? 'J' : 'I';
      ctx.fillText(text, (platform.x + platform.width / 2) * scale, (platform.y + platform.height / 2 + 5) * scale);
    }
  });

  // Draw boundary walls
  ctx.strokeStyle = '#e74c3c';
  ctx.lineWidth = 4 * scale;
  ctx.strokeRect(2 * scale, 2 * scale, (gameState.stage.width - 4) * scale, (gameState.stage.height - 4) * scale);

  // Draw players
  gameState.players.forEach(player => {
    // Draw glow effect if tagged
    if (player.isTagged) {
      ctx.shadowBlur = 20 * scale;
      ctx.shadowColor = '#ff6b6b';

      // Animated glow
      const glowSize = 10 * scale + Math.sin(Date.now() / 100) * 5 * scale;
      ctx.fillStyle = 'rgba(255, 107, 107, 0.3)';
      ctx.fillRect(
        (player.x - 5) * scale,
        (player.y - 5) * scale,
        (player.width + 10) * scale,
        (player.height + 10) * scale
      );
    }

    // Draw invincibility shield
    if (player.invincible) {
      ctx.strokeStyle = '#f39c12';
      ctx.lineWidth = 3 * scale;
      ctx.strokeRect(
        (player.x - 3) * scale,
        (player.y - 3) * scale,
        (player.width + 6) * scale,
        (player.height + 6) * scale
      );
    }

    // Draw player
    ctx.fillStyle = player.color;
    ctx.fillRect(
      player.x * scale,
      player.y * scale,
      player.width * scale,
      player.height * scale
    );

    // Reset shadow
    ctx.shadowBlur = 0;

    // Draw player name
    ctx.fillStyle = 'white';
    ctx.font = `${14 * scale}px Arial`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'black';
    ctx.lineWidth = 3 * scale;
    ctx.strokeText(player.name, (player.x + player.width / 2) * scale, (player.y - 10) * scale);
    ctx.fillText(player.name, (player.x + player.width / 2) * scale, (player.y - 10) * scale);
  });

  // Draw game info
  updateTimerDisplay();
}

function updateTimerDisplay() {
  const timerDisplay = document.getElementById('timerDisplay');
  timerDisplay.innerHTML = '';

  gameState.players.forEach(player => {
    const timerItem = document.createElement('div');
    timerItem.className = 'timer-item';

    if (player.id === gameState.taggedPlayer) {
      timerItem.classList.add('tagged');
    }

    const colorBox = document.createElement('div');
    colorBox.className = 'timer-color';
    colorBox.style.backgroundColor = player.color;

    const nameSpan = document.createElement('span');
    nameSpan.textContent = player.name + ':';

    const timerValue = document.createElement('span');
    timerValue.className = 'timer-value';
    const time = gameState.timers[player.id] || 0;
    timerValue.textContent = time.toFixed(1) + 's';

    timerItem.appendChild(colorBox);
    timerItem.appendChild(nameSpan);
    timerItem.appendChild(timerValue);

    timerDisplay.appendChild(timerItem);
  });
}

// ==================== INPUT HANDLING ====================

window.addEventListener('keydown', (e) => {
  keys[e.key] = true;

  // Prevent arrow key scrolling
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
    e.preventDefault();
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.key] = false;
});

// Mobile controls
document.getElementById('leftBtn').addEventListener('touchstart', (e) => {
  e.preventDefault();
  touchControls.left = true;
});

document.getElementById('leftBtn').addEventListener('touchend', (e) => {
  e.preventDefault();
  touchControls.left = false;
});

document.getElementById('rightBtn').addEventListener('touchstart', (e) => {
  e.preventDefault();
  touchControls.right = true;
});

document.getElementById('rightBtn').addEventListener('touchend', (e) => {
  e.preventDefault();
  touchControls.right = false;
});

document.getElementById('jumpBtn').addEventListener('touchstart', (e) => {
  e.preventDefault();
  touchControls.jump = true;
});

document.getElementById('jumpBtn').addEventListener('touchend', (e) => {
  e.preventDefault();
  // Jump flag is reset in updateLocalPlayer
});

// ==================== SOCKET EVENTS ====================

socket.on('lobbyUpdate', (data) => {
  updateLobby(data);
});

socket.on('gameStart', (data) => {
  gameState.stage = data.stage;
  gameState.players = data.players;
  gameState.taggedPlayer = data.taggedPlayer;
  gameState.timers = data.timers;

  // Find local player and set as localPlayer
  gameState.localPlayer = gameState.players.find(p => p.id === gameState.playerId);

  // Add missing properties
  gameState.players.forEach(player => {
    player.onGround = false;
    if (!player.speedBoost) player.speedBoost = 1;
    if (!player.jumpBoost) player.jumpBoost = 1;
    if (!player.invincible) player.invincible = false;
    if (!player.invincibleUntil) player.invincibleUntil = 0;
  });

  showScreen('gameScreen');
});

socket.on('playerMoved', (data) => {
  const player = gameState.players.find(p => p.id === data.playerId);
  if (player && player.id !== gameState.playerId) {
    player.x = data.x;
    player.y = data.y;
    player.vx = data.vx;
    player.vy = data.vy;
  }
});

socket.on('tagOccurred', (data) => {
  const tagger = gameState.players.find(p => p.id === data.tagger);
  const tagged = gameState.players.find(p => p.id === data.tagged);

  if (tagger) {
    tagger.isTagged = false;
    tagger.speedBoost = 1;
  }

  if (tagged) {
    tagged.isTagged = true;
    tagged.speedBoost = 1.3;
    tagged.invincible = true;
    tagged.invincibleUntil = Date.now() + 2000;
  }

  gameState.taggedPlayer = data.newTaggedPlayer;

  // Visual feedback
  const gameInfo = document.getElementById('gameInfo');
  gameInfo.textContent = `${tagger.name} tagged ${tagged.name}!`;
  setTimeout(() => {
    gameInfo.textContent = '';
  }, 2000);
});

socket.on('timerUpdate', (data) => {
  gameState.timers = data.timers;
  gameState.taggedPlayer = data.taggedPlayer;
});

socket.on('abilityActivated', (data) => {
  const player = gameState.players.find(p => p.id === data.playerId);
  if (player) {
    if (data.abilityType === 'speed') {
      player.speedBoost = Math.max(player.speedBoost, 1.5);
    } else if (data.abilityType === 'jump') {
      player.jumpBoost = 1.5;
    } else if (data.abilityType === 'invincible') {
      player.invincible = true;
      player.invincibleUntil = Date.now() + 3000;
    }
  }
});

socket.on('playerLeft', (data) => {
  gameState.players = data.players;

  if (gameState.screen === 'lobbyScreen') {
    updateLobby({ players: data.players, host: data.host });
  }
});

socket.on('gameEnded', (data) => {
  showScreen('gameOverScreen');

  const title = document.getElementById('gameOverTitle');
  const message = document.getElementById('gameOverMessage');

  if (data.reason === 'Timer ran out') {
    const loser = gameState.players.find(p => p.id === data.loser);
    const winner = gameState.players.find(p => p.id === data.winner);

    if (data.loser === gameState.playerId) {
      title.textContent = 'You Lost!';
      message.innerHTML = `<span class="loser">Your timer ran out!</span>`;
    } else {
      title.textContent = 'You Won!';
      message.innerHTML = `<span class="winner">${loser?.name || 'A player'}'s timer ran out!</span>`;
    }
  } else {
    title.textContent = 'Game Over';
    message.innerHTML = data.reason;
  }
});

document.getElementById('backToMenuBtn').addEventListener('click', () => {
  location.reload();
});

// Window resize
window.addEventListener('resize', () => {
  if (gameState.screen === 'gameScreen') {
    resizeCanvas();
  }
});
