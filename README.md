# Darthmoth - Multiplayer Tag Game

A real-time multiplayer 2D tag game built with Node.js, Socket.io, and HTML5 Canvas.

## Game Overview

Darthmoth is a fast-paced tag game where players compete to avoid being "it" when the timer runs out. The last player standing wins!

### Features

- **Multiplayer**: 2-10 players per game
- **Real-time gameplay**: Powered by Socket.io
- **Host & Join System**: Create a game and share a 6-character code
- **Dynamic Platforms**: Randomly generated stages with multiple platform layers
- **Special Abilities**: Speed boost, jump boost, and invincibility platforms
- **Mobile Support**: Touch controls for mobile devices
- **Visual Effects**: Glow effects for tagged players, invincibility shields

### Game Mechanics

1. **Creating a Game**: One player creates a game and receives a unique code
2. **Joining**: Other players join using the host code
3. **Objective**: Avoid being "it" when your timer runs out
4. **Tagging**: Tagged players move faster and have a glowing effect
5. **Timer System**: When tagged, your timer counts down. Tag someone else to stop it!
6. **Special Platforms**:
   - Blue (S): Speed boost for 5 seconds
   - Green (J): Jump boost for 5 seconds
   - Orange (I): Invincibility for 3 seconds

## Installation

```bash
# Install dependencies
npm install

# Start the server
npm start
```

The server will start on port 3000 (or PORT environment variable).

## How to Play

### Desktop Controls
- **Arrow Keys** or **WASD**: Move left/right
- **Space** or **Up Arrow** or **W**: Jump

### Mobile Controls
- Use on-screen buttons for movement and jumping

### Game Flow
1. Enter your name
2. Create a game or join with a code
3. Wait for at least 2 players
4. Host starts the game
5. Avoid being "it" when your timer hits zero!

## Technical Stack

- **Backend**: Node.js, Express, Socket.io
- **Frontend**: HTML5 Canvas, Vanilla JavaScript
- **Real-time Communication**: WebSockets via Socket.io

## Game Rules

- Minimum 2 players, maximum 10 players
- Each player starts with 30 seconds
- Tagged player's timer counts down
- Tagged player gets 30% speed boost
- 2-second invincibility after being tagged
- First player whose timer reaches zero loses
- Game ends when one player's timer runs out

## Development

The project structure:
```
Darthmoth/
├── server.js           # Backend server and game logic
├── public/
│   ├── index.html      # Main HTML structure
│   ├── style.css       # Styles and responsive design
│   └── game.js         # Client-side game logic and rendering
└── package.json        # Dependencies
```

## License

ISC
