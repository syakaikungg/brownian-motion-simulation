class Vector {
    constructor(x, y) {
        this.x = x;
        this.y = y;
    }

    add(v) { return new Vector(this.x + v.x, this.y + v.y); }
    sub(v) { return new Vector(this.x - v.x, this.y - v.y); }
    mult(n) { return new Vector(this.x * n, this.y * n); }
    mag() { return Math.sqrt(this.x * this.x + this.y * this.y); }
    
    normalize() {
        const m = this.mag();
        if (m !== 0) return this.mult(1 / m);
        return new Vector(0, 0);
    }

    static dot(v1, v2) { return v1.x * v2.x + v1.y * v2.y; }
    
    // Static utility to get distance squared (faster than distance)
    static distSq(v1, v2) {
        const dx = v1.x - v2.x;
        const dy = v1.y - v2.y;
        return dx*dx + dy*dy;
    }
}

class Particle {
    constructor(x, y, vx, vy, radius, mass, color, isColloid = false) {
        this.pos = new Vector(x, y);
        this.vel = new Vector(vx, vy);
        this.radius = radius;
        this.mass = mass;
        this.color = color;
        this.isColloid = isColloid;
        this.path = []; // Trace path for colloid
    }

    update(dt, width, height) {
        this.pos = this.pos.add(this.vel.mult(dt));

        // Wall collisions
        if (this.pos.x - this.radius < 0) {
            this.pos.x = this.radius;
            this.vel.x *= -1;
        } else if (this.pos.x + this.radius > width) {
            this.pos.x = width - this.radius;
            this.vel.x *= -1;
        }

        if (this.pos.y - this.radius < 0) {
            this.pos.y = this.radius;
            this.vel.y *= -1;
        } else if (this.pos.y + this.radius > height) {
            this.pos.y = height - this.radius;
            this.vel.y *= -1;
        }

        // Record path for colloid
        if (this.isColloid) {
            if (this.path.length === 0 || Vector.distSq(this.pos, this.path[this.path.length-1]) > 4) {
                this.path.push(new Vector(this.pos.x, this.pos.y));
                if (this.path.length > 500) this.path.shift();
            }
        }
    }

    draw(ctx) {
        ctx.beginPath();
        ctx.arc(this.pos.x, this.pos.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.closePath();

        if (this.isColloid) {
            ctx.beginPath();
            ctx.strokeStyle = 'rgba(255, 235, 59, 0.5)';
            ctx.lineWidth = 2;
            for (let i = 0; i < this.path.length; i++) {
                const p = this.path[i];
                if (i === 0) ctx.moveTo(p.x, p.y);
                else ctx.lineTo(p.x, p.y);
            }
            ctx.lineTo(this.pos.x, this.pos.y);
            ctx.stroke();
            ctx.closePath();
        }
    }
}

class Simulation {
    constructor() {
        this.canvas = document.getElementById('simCanvas');
        this.ctx = this.canvas.getContext('2d', { alpha: false });
        this.width = 800;
        this.height = 600;
        this.canvas.width = this.width;
        this.canvas.height = this.height;
        
        this.particles = [];
        this.timeStep = 1;
        this.collisionCount = 0;
        this.collisionDisplay = document.getElementById('collisionCount');
        
        // Settings
        this.SOLVENT_COUNT = 300;
        this.SOLVENT_RADIUS = 3;
        this.SOLVENT_MASS = 1;
        this.SOLVENT_SPEED = 4;
        
        this.COLLOID_RADIUS = 30;
        this.COLLOID_MASS = 100; // Much heavier
        
        this.init();
        
        // Controls
        document.getElementById('restartBtn').addEventListener('click', () => this.init());
        const speedRange = document.getElementById('speedRange');
        speedRange.addEventListener('input', (e) => this.timeStep = parseFloat(e.target.value));
        
        this.animate = this.animate.bind(this);
        requestAnimationFrame(this.animate);
    }

    init() {
        this.particles = [];
        this.collisionCount = 0;
        
        // Create Colloid (Center)
        const colloid = new Particle(
            this.width / 2,
            this.height / 2,
            0, 0,
            this.COLLOID_RADIUS,
            this.COLLOID_MASS,
            '#FDD835', // Yellow 600
            true
        );
        this.particles.push(colloid);
        
        // Create Solvent
        for (let i = 0; i < this.SOLVENT_COUNT; i++) {
            let p;
            let overlapping = true;
            while (overlapping) {
                const r = this.SOLVENT_RADIUS;
                const x = r + Math.random() * (this.width - 2*r);
                const y = r + Math.random() * (this.height - 2*r);
                
                // Random velocity
                const angle = Math.random() * Math.PI * 2;
                const vx = Math.cos(angle) * this.SOLVENT_SPEED;
                const vy = Math.sin(angle) * this.SOLVENT_SPEED;
                
                p = new Particle(x, y, vx, vy, r, this.SOLVENT_MASS, '#4FC3F7'); // Light Blue 300
                
                // Check overlap with colloid (ignore overlap with other solvent for simpler init)
                const dSq = Vector.distSq(p.pos, colloid.pos);
                const minDist = r + colloid.radius + 2;
                if (dSq > minDist * minDist) {
                    overlapping = false;
                }
            }
            this.particles.push(p);
        }
    }

    resolveCollisions() {
        // Simple O(N^2) check. For 300 particles it's fine.
        // We could optimize with a grid, but let's see performance first.
        
        // Since we are updating positions then checking collisions, we might get overlap.
        // We separate them immediately.
        
        for (let i = 0; i < this.particles.length; i++) {
            for (let j = i + 1; j < this.particles.length; j++) {
                const p1 = this.particles[i];
                const p2 = this.particles[j];
                
                const distSq = Vector.distSq(p1.pos, p2.pos);
                const minDist = p1.radius + p2.radius;
                
                if (distSq < minDist * minDist) {
                    // Collision detected
                    const dist = Math.sqrt(distSq);
                    
                    // Normal vector
                    const nx = (p2.pos.x - p1.pos.x) / dist;
                    const ny = (p2.pos.y - p1.pos.y) / dist;
                    
                    // Relative velocity
                    const dvx = p1.vel.x - p2.vel.x;
                    const dvy = p1.vel.y - p2.vel.y;
                    
                    // Velocity along normal
                    const velAlongNormal = dvx * nx + dvy * ny;
                    
                    // Do not resolve if velocities are separating
                    if (velAlongNormal < 0) continue; // Actually we want > 0 if p1-p2, but dv is p1-p2. 
                    // Let's re-derive: v_rel = v1 - v2. r_rel = r1 - r2 (vector from 2 to 1?). 
                    // Let's stick to standard impulse derivation.
                    
                    // Impulse scalar
                    let jVal = -(1 + 1) * velAlongNormal; // e = 1 for elastic
                    jVal /= (1 / p1.mass + 1 / p2.mass);
                    
                    // Apply impulse
                    const impulseX = jVal * nx;
                    const impulseY = jVal * ny;
                    
                    p1.vel.x += impulseX / p1.mass;
                    p1.vel.y += impulseY / p1.mass; // Typo fix potential: impulseY
                    p2.vel.x -= impulseX / p2.mass;
                    p2.vel.y -= impulseY / p2.mass;
                    
                    // Positional correction (prevent sticking)
                    const overlap = minDist - dist;
                    const correctionX = nx * overlap * 0.5; // Split correction
                    const correctionY = ny * overlap * 0.5; // Split correction
                    
                    // Correction should be weighted by inverse mass to be physically accurate, 
                    // but simple splitting is often stable enough for visual sim.
                    // Let's do inverse mass weighting for stability with heavy colloid.
                    const totalInvMass = (1/p1.mass + 1/p2.mass);
                    const c1 = (1/p1.mass) / totalInvMass;
                    const c2 = (1/p2.mass) / totalInvMass;
                    
                    p1.pos.x -= correctionX * c1 * 2; // *2 because correction was halved above? No, let's just use full overlap * weight
                    p1.pos.y -= correctionY * c1 * 2;
                    p2.pos.x += correctionX * c2 * 2;
                    p2.pos.y += correctionY * c2 * 2;

                    this.collisionCount++;
                }
            }
        }
        this.collisionDisplay.textContent = this.collisionCount;
    }

    animate() {
        // Clear background
        this.ctx.fillStyle = '#1a1a1a';
        this.ctx.fillRect(0, 0, this.width, this.height);
        
        // Physics Sub-stepping for stability
        const steps = 4;
        const dt = this.timeStep / steps;
        
        for(let s=0; s<steps; s++) {
            for (let p of this.particles) {
                p.update(dt, this.width, this.height);
            }
            this.resolveCollisions();
        }

        // Draw
        for (let p of this.particles) {
            p.draw(this.ctx);
        }

        requestAnimationFrame(this.animate);
    }
}

// Start simulation when DOM is loaded
window.onload = () => {
    new Simulation();
};
