const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const LOGICAL_SIZE = 800; // 800x800 internal resolution
canvas.width = LOGICAL_SIZE;
canvas.height = LOGICAL_SIZE;

// --- PROCEDURAL BACKGROUND ---
const bgCanvas = document.createElement('canvas');
bgCanvas.width = LOGICAL_SIZE;
bgCanvas.height = LOGICAL_SIZE;
const bgCtx = bgCanvas.getContext('2d');

function generateBoard() {
    bgCtx.fillStyle = '#0f1f0a';
    bgCtx.fillRect(0,0,LOGICAL_SIZE,LOGICAL_SIZE);
    
    let hexSize = 25;
    let hexHeight = hexSize * Math.sqrt(3);
    let hexWidth = hexSize * 2;
    let xOffset = hexSize * 1.5;
    let cols = Math.ceil(LOGICAL_SIZE / xOffset) + 1;
    let rows = Math.ceil(LOGICAL_SIZE / hexHeight) + 1;
    
    bgCtx.lineWidth = 1;
    bgCtx.strokeStyle = 'rgba(100, 255, 100, 0.08)';
    
    for(let col = 0; col < cols; col++) {
        for(let row = 0; row < rows; row++) {
            let cx = col * xOffset;
            let cy = row * hexHeight;
            if (col % 2 === 1) cy += hexHeight / 2;
            
            bgCtx.beginPath();
            for (let i = 0; i < 6; i++) {
                const angle = Math.PI / 3 * i;
                const hx = cx + hexSize * Math.cos(angle);
                const hy = cy + hexSize * Math.sin(angle);
                if (i === 0) bgCtx.moveTo(hx, hy);
                else bgCtx.lineTo(hx, hy);
            }
            bgCtx.closePath();
            
            // Randomly shade some hexes for an organic feel
            let shade = Math.random();
            if(shade > 0.8) bgCtx.fillStyle = '#11220c';
            else if(shade > 0.4) bgCtx.fillStyle = '#162b10';
            else bgCtx.fillStyle = '#193312';
            
            bgCtx.fill();
            bgCtx.stroke();
        }
    }
    
    // Add some faint glowing "fireflies" for atmosphere
    for(let i=0; i<60; i++) {
        bgCtx.fillStyle = `rgba(150, 255, 100, ${Math.random()*0.3+0.1})`;
        bgCtx.beginPath();
        bgCtx.arc(Math.random()*LOGICAL_SIZE, Math.random()*LOGICAL_SIZE, Math.random()*2+1, 0, Math.PI*2);
        bgCtx.shadowBlur = 10;
        bgCtx.shadowColor = '#96ff64';
        bgCtx.fill();
    }
    bgCtx.shadowBlur = 0;
}
generateBoard();

// --- STATE VARIABLES ---
let gameState = 'start'; // start, playing, paused, gameover
let difficulty = 'medium'; 
let score = 0;
let highScore = localStorage.getItem('jungleSnakeHighScore') || 0;
let combo = 0;
let comboTimer = 0;
let inputMode = 'mouse';
let lives = 3;

let snake = null;
let foodManager = null;
let particleSystem = null;

// Controls State
let keys = { ArrowLeft: false, ArrowRight: false, a: false, d: false };

// --- DOM ELEMENTS ---
const startScreen = document.getElementById('start-screen');
const hud = document.getElementById('hud');
const pauseScreen = document.getElementById('pause-screen');
const gameOverScreen = document.getElementById('game-over-screen');
const diffBtns = document.querySelectorAll('.diff-btn');
const uiScore = document.getElementById('score');
const uiHighScore = document.getElementById('high-score');
const uiFinalScore = document.getElementById('final-score');
const comboStatus = document.getElementById('combo-status');
const powerupStatus = document.getElementById('powerup-status');
const uiLives = document.getElementById('lives-display');

uiHighScore.innerText = String(highScore).padStart(5, '0');

function updateLivesUI() {
    uiLives.innerText = '❤️'.repeat(lives) + '🖤'.repeat(3 - lives);
}

// --- AUDIO SYSTEM ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playSound(type) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const now = audioCtx.currentTime;
    osc.connect(gain); gain.connect(audioCtx.destination);
    
    switch(type) {
        case 'eat': 
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(400, now);
            osc.frequency.exponentialRampToValueAtTime(800, now + 0.1);
            gain.gain.setValueAtTime(0.3, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
            osc.start(now); osc.stop(now + 0.1); break;
        case 'eatBig': 
            osc.type = 'square';
            osc.frequency.setValueAtTime(300, now);
            osc.frequency.linearRampToValueAtTime(600, now + 0.2);
            gain.gain.setValueAtTime(0.4, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
            osc.start(now); osc.stop(now + 0.3); break;
        case 'powerup':
            osc.type = 'sine';
            osc.frequency.setValueAtTime(500, now);
            osc.frequency.linearRampToValueAtTime(1000, now + 0.1);
            osc.frequency.linearRampToValueAtTime(1500, now + 0.2);
            gain.gain.setValueAtTime(0.3, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.3);
            osc.start(now); osc.stop(now + 0.3); break;
        case 'hurt': 
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(200, now);
            osc.frequency.exponentialRampToValueAtTime(50, now + 0.3);
            gain.gain.setValueAtTime(0.5, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
            osc.start(now); osc.stop(now + 0.3); break;
        case 'die': 
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(150, now);
            osc.frequency.exponentialRampToValueAtTime(30, now + 0.8);
            gain.gain.setValueAtTime(0.5, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.8);
            osc.start(now); osc.stop(now + 0.8); break;
        case 'click':
            osc.type = 'sine';
            osc.frequency.setValueAtTime(800, now);
            gain.gain.setValueAtTime(0.1, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
            osc.start(now); osc.stop(now + 0.05); break;
    }
}

function randomFloat(min, max) { return Math.random() * (max - min) + min; }

// --- DRAWING HELPERS ---
function drawApple(ctx, x, y, sizeMod = 1) {
    let r = 12 * sizeMod;
    ctx.fillStyle = '#e62e2e';
    ctx.beginPath(); ctx.arc(x, y + 2, r, 0, Math.PI*2); ctx.fill();
    // highlight
    ctx.fillStyle = '#ff8888';
    ctx.beginPath(); ctx.arc(x - r/3, y - r/4 + 2, r/3, 0, Math.PI*2); ctx.fill();
    // Stem
    ctx.fillStyle = '#4a2e15';
    ctx.fillRect(x - 1, y - r - 4, 3, 7);
    // Leaf
    ctx.fillStyle = '#388e3c';
    ctx.beginPath(); ctx.ellipse(x + 5, y - r - 2, 5, 2.5, Math.PI/4, 0, Math.PI*2); ctx.fill();
}

function drawBomb(ctx, x, y, pulse) {
    let r = 12 + Math.sin(pulse)*2;
    // Spark / Fuse
    ctx.strokeStyle = '#aaa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + 10, y - r - 10, x + 15, y - r - 5);
    ctx.stroke();
    // Spark particle
    ctx.fillStyle = '#ff9900';
    ctx.beginPath();
    ctx.arc(x + 15 + Math.random()*2-1, y - r - 5 + Math.random()*2-1, 3, 0, Math.PI*2);
    ctx.fill();
    // Bomb body
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(x, y + 2, r+2, 0, Math.PI*2); ctx.fill();
    // highlight
    ctx.fillStyle = '#555';
    ctx.beginPath(); ctx.arc(x - r/3, y - r/4 + 2, r/3, 0, Math.PI*2); ctx.fill();
    // fuse cap
    ctx.fillStyle = '#666';
    ctx.fillRect(x - 4, y - r - 2, 8, 5);
}

function drawPowerup(ctx, x, y, subType) {
    let r = 10;
    ctx.fillStyle = subType === 'speed' ? '#00e5ff' : (subType === 'slow' ? '#d500f9' : '#ffeb3b');
    ctx.beginPath();
    for(let i=0; i<5; i++) {
        ctx.lineTo(x + Math.cos((18 + i*72)/180*Math.PI)*r, y - Math.sin((18 + i*72)/180*Math.PI)*r);
        ctx.lineTo(x + Math.cos((54 + i*72)/180*Math.PI)*(r/2), y - Math.sin((54 + i*72)/180*Math.PI)*(r/2));
    }
    ctx.closePath(); ctx.fill();
}

// --- CLASSES ---
class ParticleSystem {
    constructor() { this.particles = []; }
    emit(x, y, color, count = 10, speed = 40, size = 4) {
        for(let i=0; i<count; i++) {
            this.particles.push({
                x: x, y: y,
                vx: (Math.random() - 0.5) * speed * 2,
                vy: (Math.random() - 0.5) * speed * 2,
                life: 1.0, color: color, size: Math.random() * size + 2
            });
        }
    }
    update(dt) {
        for(let i = this.particles.length - 1; i >= 0; i--) {
            let p = this.particles[i];
            p.x += p.vx * dt; p.y += p.vy * dt;
            p.life -= dt * 2.5;
            if (p.life <= 0) this.particles.splice(i, 1);
        }
    }
    draw(ctx) {
        for (let p of this.particles) {
            ctx.fillStyle = p.color;
            ctx.globalAlpha = Math.max(0, p.life);
            ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1.0;
    }
}

class FoodManager {
    constructor() {
        this.foods = []; // array of {x, y, r, type, subType, life, pulse}
        this.spawnTimer = 0;
        this.poisonTimer = 0;
    }
    getSafeSpawnPos(r) {
        let x, y, safe = false, tries = 0;
        while(!safe && tries < 50) {
            x = randomFloat(30, LOGICAL_SIZE-30);
            y = randomFloat(30, LOGICAL_SIZE-30);
            safe = true;
            if (snake) {
                if (Math.hypot(snake.x - x, snake.y - y) < snake.headRadius + r + 40) safe = false;
                for(let seg of snake.segments) {
                    if (Math.hypot(seg.x - x, seg.y - y) < 14 + r + 20) { safe = false; break; }
                }
            }
            tries++;
        }
        return {x, y};
    }
    spawnSmall() {
        let pos = this.getSafeSpawnPos(8);
        this.foods.push({ x: pos.x, y: pos.y, r: 8, type: 'small', pulse: 0 });
    }
    spawnNormal() {
        let pos = this.getSafeSpawnPos(12);
        this.foods.push({ x: pos.x, y: pos.y, r: 12, type: 'normal', pulse: 0 });
    }
    spawnBig() {
        let pos = this.getSafeSpawnPos(18);
        this.foods.push({ x: pos.x, y: pos.y, r: 18, type: 'big', pulse: 0, life: 10 });
    }
    spawnBomb() {
        let pos = this.getSafeSpawnPos(14);
        this.foods.push({ x: pos.x, y: pos.y, r: 14, type: 'bomb', pulse: 0, life: 15 });
    }
    spawnPower() {
        let st = ['speed', 'slow', 'shield'][Math.floor(Math.random()*3)];
        let pos = this.getSafeSpawnPos(12);
        this.foods.push({ x: pos.x, y: pos.y, r: 12, type: 'power', subType: st, pulse: 0, life: 8 });
    }
    
    update(dt) {
        for(let i = this.foods.length - 1; i >= 0; i--) {
            let f = this.foods[i];
            f.pulse += dt * 5;
            if(f.life !== undefined) {
                f.life -= dt;
                if(f.life <= 0) this.foods.splice(i, 1);
            }
        }
        
        let normals = this.foods.filter(f => f.type === 'normal').length;
        let smalls = this.foods.filter(f => f.type === 'small').length;
        if(normals < 1) this.spawnNormal();
        if(smalls < 2) this.spawnSmall();
        if(difficulty === 'hard' && normals < 2) this.spawnNormal();
        
        this.spawnTimer += dt;
        if(this.spawnTimer > 10) {
            this.spawnTimer = 0;
            if(Math.random() < 0.3) this.spawnBig();
            else if(Math.random() < 0.2) this.spawnPower();
        }
        
        this.poisonTimer += dt;
        let pLimit = difficulty === 'hard' ? 5 : (difficulty === 'medium' ? 8 : 12);
        if(this.poisonTimer > pLimit) {
            this.poisonTimer = 0;
            this.spawnBomb();
            if(difficulty === 'hard' && Math.random() < 0.5) this.spawnBomb();
        }
    }
    
    draw(ctx) {
        for(let f of this.foods) {
            if(f.type === 'small') drawApple(ctx, f.x, f.y, 0.7);
            else if(f.type === 'normal') drawApple(ctx, f.x, f.y, 1);
            else if(f.type === 'big') {
                ctx.save();
                ctx.translate(f.x, f.y);
                ctx.scale(1 + Math.sin(f.pulse)*0.05, 1 + Math.sin(f.pulse)*0.05);
                ctx.translate(-f.x, -f.y);
                drawApple(ctx, f.x, f.y, 1.5);
                ctx.restore();
            }
            else if(f.type === 'bomb') drawBomb(ctx, f.x, f.y, f.pulse);
            else if(f.type === 'power') drawPowerup(ctx, f.x, f.y, f.subType);
        }
    }
}

class RealSnake {
    constructor() {
        this.x = LOGICAL_SIZE/2; 
        this.y = LOGICAL_SIZE/2;
        this.angle = 0;
        this.baseSpeed = 160;
        this.turnSpeed = 4.0; // rad/sec
        
        this.segments = []; 
        this.length = 15; 
        this.spacing = 10; 
        for(let i=0; i<this.length; i++) this.segments.push({x: this.x - i*this.spacing, y: this.y});
        
        this.activePowerups = {};
        this.isInvincible = false;
        this.invincibilityTimer = 0;
        this.headRadius = 16;
    }
    
    get speed() {
        let s = this.baseSpeed;
        if(difficulty === 'hard') s += 40;
        else if (difficulty === 'easy') s -= 30;
        if(this.activePowerups['speed'] > 0) s += 100;
        return s;
    }

    takeDamage() {
        if (this.isInvincible || this.activePowerups['shield'] > 0) {
            this.activePowerups['shield'] = 0;
            particleSystem.emit(this.x, this.y, '#ffffff', 40, 80, 4);
            playSound('powerup');
            return;
        }
        
        lives--;
        updateLivesUI();
        if (lives <= 0) gameOver();
        else {
            playSound('hurt');
            this.isInvincible = true;
            this.invincibilityTimer = 2.0;
            score = Math.max(0, score - 500);
            uiScore.innerText = String(score).padStart(5, '0');
            combo = 0;
            // Shrink
            if(this.segments.length > 8) {
                for(let i=0; i<4; i++) {
                    let tail = this.segments.pop();
                    particleSystem.emit(tail.x, tail.y, '#4caf50', 10, 30, 3);
                }
            }
        }
    }

    update(dt) {
        // Powerups
        if (this.invincibilityTimer > 0) {
            this.invincibilityTimer -= dt;
            if (this.invincibilityTimer <= 0) this.isInvincible = false;
        }
        for(let key in this.activePowerups) {
            if(this.activePowerups[key] > 0) {
                this.activePowerups[key] -= dt;
                powerupStatus.innerText = key.toUpperCase() + ` ${(this.activePowerups[key]).toFixed(1)}s`;
                if(this.activePowerups[key] <= 0) powerupStatus.innerText = '';
            }
        }

        // Turning Logic
        if (inputMode === 'mouse') {
            let targetAngle = Math.atan2(mouseLogical.y - this.y, mouseLogical.x - this.x);
            // Shortest rotational path
            let diff = targetAngle - this.angle;
            while(diff < -Math.PI) diff += Math.PI*2;
            while(diff > Math.PI) diff -= Math.PI*2;
            
            // Limit turn speed
            let maxTurn = this.turnSpeed * dt;
            if(Math.abs(diff) < maxTurn) this.angle = targetAngle;
            else this.angle += Math.sign(diff) * maxTurn;
        } else {
            // Keyboard turning
            if(keys.ArrowLeft || keys.a) this.angle -= this.turnSpeed * dt;
            if(keys.ArrowRight || keys.d) this.angle += this.turnSpeed * dt;
        }
        
        // Move Head
        this.x += Math.cos(this.angle) * this.speed * dt;
        this.y += Math.sin(this.angle) * this.speed * dt;
        
        // Wrap around borders
        if(this.x < 0) this.x += LOGICAL_SIZE;
        if(this.x > LOGICAL_SIZE) this.x -= LOGICAL_SIZE;
        if(this.y < 0) this.y += LOGICAL_SIZE;
        if(this.y > LOGICAL_SIZE) this.y -= LOGICAL_SIZE;

        // Update Segments (Inverse Kinematics)
        let cx = this.x; let cy = this.y;
        for(let i=0; i<this.segments.length; i++) {
            let seg = this.segments[i];
            let dx = cx - seg.x;
            let dy = cy - seg.y;
            
            // Handle wrap-around distance jump visually
            if(Math.abs(dx) > LOGICAL_SIZE/2) dx -= Math.sign(dx)*LOGICAL_SIZE;
            if(Math.abs(dy) > LOGICAL_SIZE/2) dy -= Math.sign(dy)*LOGICAL_SIZE;

            let dist = Math.hypot(dx, dy);
            if(dist > this.spacing) {
                let overlap = dist - this.spacing;
                let dirX = dx / dist;
                let dirY = dy / dist;
                seg.x += dirX * overlap;
                seg.y += dirY * overlap;
            }
            
            // Apply wrap to segment itself
            if(seg.x < 0) seg.x += LOGICAL_SIZE;
            if(seg.x > LOGICAL_SIZE) seg.x -= LOGICAL_SIZE;
            if(seg.y < 0) seg.y += LOGICAL_SIZE;
            if(seg.y > LOGICAL_SIZE) seg.y -= LOGICAL_SIZE;
            
            cx = seg.x; cy = seg.y;
        }

        // Collisions
        // Foods
        for(let i=0; i<foodManager.foods.length; i++) {
            let f = foodManager.foods[i];
            if(Math.hypot(this.x - f.x, this.y - f.y) < this.headRadius + f.r + 5) {
                if(f.type === 'small') {
                    addScore(50); playSound('eat');
                    this.segments.push({x: this.segments[this.segments.length-1].x, y: this.segments[this.segments.length-1].y});
                    particleSystem.emit(f.x, f.y, '#e62e2e', 10, 30, 3);
                } else if(f.type === 'normal') {
                    addScore(100); playSound('eat');
                    for(let j=0; j<2; j++) this.segments.push({x: this.segments[this.segments.length-1].x, y: this.segments[this.segments.length-1].y});
                    particleSystem.emit(f.x, f.y, '#e62e2e', 20, 50, 4);
                } else if (f.type === 'big') {
                    addScore(500); playSound('eatBig');
                    for(let j=0; j<4; j++) this.segments.push({x: this.segments[this.segments.length-1].x, y: this.segments[this.segments.length-1].y});
                    particleSystem.emit(f.x, f.y, '#ffd700', 40, 80, 5);
                } else if (f.type === 'power') {
                    addScore(300); playSound('powerup');
                    this.activePowerups[f.subType] = 8.0;
                    powerupStatus.style.color = (f.subType==='speed'||f.subType==='shield')?'#00e5ff':(f.subType==='slow'?'#d500f9':'#ffeb3b');
                    particleSystem.emit(f.x, f.y, '#ffffff', 30, 60, 4);
                } else if (f.type === 'bomb') {
                    this.takeDamage();
                    particleSystem.emit(f.x, f.y, '#222222', 40, 80, 5);
                    particleSystem.emit(f.x, f.y, '#ff9900', 20, 100, 3);
                }
                foodManager.foods.splice(i, 1);
                break;
            }
        }

        // Self collision
        if (!this.isInvincible) {
            for(let i=15; i<this.segments.length; i++) {
                let seg = this.segments[i];
                let dx = this.x - seg.x; let dy = this.y - seg.y;
                if(Math.abs(dx) > LOGICAL_SIZE/2) dx -= Math.sign(dx)*LOGICAL_SIZE;
                if(Math.abs(dy) > LOGICAL_SIZE/2) dy -= Math.sign(dy)*LOGICAL_SIZE;

                if(Math.hypot(dx, dy) < this.headRadius - 2) {
                    this.takeDamage();
                    break;
                }
            }
        }
    }

    draw(ctx) {
        if (this.isInvincible && Math.floor(performance.now() / 150) % 2 === 0) {
            ctx.globalAlpha = 0.5;
        }

        let isShielded = this.activePowerups['shield'] > 0;
        let isSpeed = this.activePowerups['speed'] > 0;
        
        // Draw segments from tail to neck
        for(let i = this.segments.length-1; i >= 0; i--) {
            let seg = this.segments[i];
            let rawRadius = 14 * (1 - Math.pow(i / this.segments.length, 2)*0.5); // taper to tail
            let r = Math.max(3, rawRadius);
            
            ctx.fillStyle = isShielded ? '#dcdcdc' : (isSpeed ? '#4ca5ff' : '#2e7d32'); // base green
            ctx.beginPath();
            ctx.arc(seg.x, seg.y, r, 0, Math.PI*2);
            ctx.fill();
            
            // Add a beautiful scale pattern overlay per segment
            if(i % 2 === 0) {
                ctx.fillStyle = isShielded ? '#bbbbbb' : (isSpeed ? '#1e88e5' : '#1b5e20'); // dark green diamond
                let dr = r * 0.7;
                ctx.beginPath();
                ctx.moveTo(seg.x, seg.y - dr);
                ctx.lineTo(seg.x + dr, seg.y);
                ctx.lineTo(seg.x, seg.y + dr);
                ctx.lineTo(seg.x - dr, seg.y);
                ctx.fill();
            }
        }

        // Draw Head
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle);
        
        ctx.fillStyle = isShielded ? '#dcdcdc' : (isSpeed ? '#4ca5ff' : '#2e7d32');
        ctx.beginPath();
        // Snout shape (flat oval)
        ctx.ellipse(4, 0, this.headRadius, this.headRadius*0.8, 0, 0, Math.PI*2);
        ctx.fill();
        
        // Eyes
        ctx.fillStyle = '#ffcc00'; // yellow reptile eyes
        ctx.beginPath(); ctx.ellipse(8, -7, 4, 2, Math.PI/6, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(8, 7, 4, 2, -Math.PI/6, 0, Math.PI*2); ctx.fill();
        
        // Pupils (slitted)
        ctx.fillStyle = '#000000';
        ctx.beginPath(); ctx.ellipse(9, -7, 1, 2, Math.PI/6, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(9, 7, 1, 2, -Math.PI/6, 0, Math.PI*2); ctx.fill();
        
        // Animated Tongue
        if (Math.floor(performance.now() / 150) % 3 === 0) {
            ctx.fillStyle = '#ff3333';
            ctx.beginPath();
            ctx.moveTo(this.headRadius + 2, 0);
            ctx.lineTo(this.headRadius + 15, -4);
            ctx.lineTo(this.headRadius + 12, 0);
            ctx.lineTo(this.headRadius + 15, 4);
            ctx.fill();
        }
        
        ctx.restore();
        ctx.globalAlpha = 1.0;
    }
}

// --- CORE FUNCTIONS ---

function initGame() {
    score = 0;
    combo = 0;
    lives = 3;
    uiScore.innerText = '00000';
    comboStatus.innerText = '';
    powerupStatus.innerText = '';
    document.getElementById('new-high-score-msg').classList.add('hidden');
    updateLivesUI();
    
    snake = new RealSnake();
    foodManager = new FoodManager();
    particleSystem = new ParticleSystem();
    
    gameState = 'playing';
    hud.classList.remove('hidden');
    startScreen.classList.remove('active');
    startScreen.classList.add('hidden');
    gameOverScreen.classList.remove('active');
    gameOverScreen.classList.add('hidden');
    pauseScreen.classList.remove('active');
    pauseScreen.classList.add('hidden');
    
    playSound('click');
    lastTime = performance.now();
    requestAnimationFrame(gameLoop);
}

function addScore(points) {
    comboTimer = 2.0; 
    combo++;
    let mult = Math.min(combo, 5); 
    let finalPoints = points * mult * (difficulty==='hard'?2:(difficulty==='easy'?1:1.5));
    score += Math.floor(finalPoints);
    uiScore.innerText = String(score).padStart(5, '0');
    
    if (combo > 1) {
        comboStatus.innerText = `x${combo} COMBO!`;
        comboStatus.style.transform = `scale(${1 + combo*0.1})`;
        setTimeout(() => comboStatus.style.transform = 'scale(1)', 100);
    }
}

function gameOver() {
    gameState = 'gameover';
    playSound('die');
    
    particleSystem.emit(snake.x, snake.y, '#ff0000', 150, 150, 5);
    
    hud.classList.add('hidden');
    gameOverScreen.classList.remove('hidden');
    gameOverScreen.classList.add('active');
    uiFinalScore.innerText = String(score).padStart(5, '0');
    
    if(score > highScore) {
        highScore = score;
        localStorage.setItem('jungleSnakeHighScore', highScore);
        uiHighScore.innerText = String(highScore).padStart(5, '0');
        document.getElementById('new-high-score-msg').classList.remove('hidden');
    }
}

function togglePause() {
    if (gameState === 'playing') {
        gameState = 'paused';
        playSound('click');
        pauseScreen.classList.remove('hidden');
        pauseScreen.classList.add('active');
    } else if (gameState === 'paused') {
        gameState = 'playing';
        playSound('click');
        pauseScreen.classList.remove('active');
        pauseScreen.classList.add('hidden');
        lastTime = performance.now();
        requestAnimationFrame(gameLoop);
    }
}

// --- GAMELOOP ---
let lastTime = 0;
function gameLoop(timestamp) {
    if (gameState !== 'playing' && gameState !== 'gameover') return;
    
    let dt = (timestamp - lastTime) / 1000;
    if (dt > 0.05) dt = 0.05; // Cap dt heavily to prevent physics leaps
    lastTime = timestamp;

    if (gameState === 'playing') {
        if (snake && snake.activePowerups && snake.activePowerups['slow'] > 0) {
            dt *= 0.4; // Global slow motion mechanics
        }

        if (comboTimer > 0) {
            comboTimer -= dt;
            if (comboTimer <= 0) { combo = 0; comboStatus.innerText = ''; }
        }

        foodManager.update(dt);
        snake.update(dt);
    }

    particleSystem.update(dt);
    
    // RENDER
    // 1. Draw procedural board
    ctx.drawImage(bgCanvas, 0, 0);

    // 2. Shadows for depth
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 15;
    ctx.shadowOffsetX = 5;
    ctx.shadowOffsetY = 5;
    
    foodManager.draw(ctx);
    snake.draw(ctx);
    
    ctx.restore();
    
    // 3. Particles
    particleSystem.draw(ctx);

    if (gameState === 'playing' || gameState === 'gameover') {
        requestAnimationFrame(gameLoop);
    }
}

// --- INPUT HANDLERS ---

window.addEventListener('keydown', (e) => {
    if(gameState === 'playing') {
        if (['ArrowLeft','a','A'].includes(e.key)) { keys.ArrowLeft = true; keys.a = true; inputMode='keyboard'; }
        if (['ArrowRight','d','D'].includes(e.key)) { keys.ArrowRight = true; keys.d = true; inputMode='keyboard'; }
        if (e.key === 'Escape') togglePause();
    }
});

window.addEventListener('keyup', (e) => {
    if (['ArrowLeft','a','A'].includes(e.key)) { keys.ArrowLeft = false; keys.a = false; }
    if (['ArrowRight','d','D'].includes(e.key)) { keys.ArrowRight = false; keys.d = false; }
});

let mouseLogical = {x: LOGICAL_SIZE/2, y: LOGICAL_SIZE/2};
canvas.addEventListener('mousemove', (e) => {
    if(gameState !== 'playing') return;
    inputMode = 'mouse';
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    mouseLogical.x = (e.clientX - rect.left) * scaleX;
    mouseLogical.y = (e.clientY - rect.top) * scaleY;
});

// Remove swipe for continuous, use touch dragging instead to steer like mouse
let isTouching = false;
canvas.addEventListener('touchstart', (e) => { isTouching = true; updateTouch(e); });
canvas.addEventListener('touchmove', (e) => { if(isTouching) updateTouch(e); });
canvas.addEventListener('touchend', () => { isTouching = false; });
function updateTouch(e) {
    if(gameState !== 'playing') return;
    inputMode = 'mouse'; // act like mouse
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    mouseLogical.x = (e.touches[0].clientX - rect.left) * scaleX;
    mouseLogical.y = (e.touches[0].clientY - rect.top) * scaleY;
}

// --- UI BUTTONS ---
document.getElementById('start-btn').addEventListener('click', initGame);
document.getElementById('restart-btn').addEventListener('click', initGame);
document.getElementById('pause-btn').addEventListener('click', togglePause);
document.getElementById('resume-btn').addEventListener('click', togglePause);
document.getElementById('quit-btn').addEventListener('click', () => {
    playSound('click');
    gameState = 'start';
    pauseScreen.classList.remove('active');
    pauseScreen.classList.add('hidden');
    hud.classList.add('hidden');
    startScreen.classList.remove('hidden');
    startScreen.classList.add('active');
});

diffBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        playSound('click');
        diffBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        difficulty = btn.dataset.diff;
    });
});
