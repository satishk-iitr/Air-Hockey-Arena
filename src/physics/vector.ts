export type Vector2 = {
  x: number;
  y: number;
};

export function subtractVectors(first: Vector2, second: Vector2): Vector2 {
  return {
    x: first.x - second.x,
    y: first.y - second.y,
  };
}

export function addVectors(first: Vector2, second: Vector2): Vector2 {
  return {
    x: first.x + second.x,
    y: first.y + second.y,
  };
}

export function scaleVector(vector: Vector2, scale: number): Vector2 {
  return {
    x: vector.x * scale,
    y: vector.y * scale,
  };
}

export function dotVectors(first: Vector2, second: Vector2) {
  return first.x * second.x + first.y * second.y;
}

export function getVectorLength(vector: Vector2) {
  return Math.hypot(vector.x, vector.y);
}

export function normalizeVector(vector: Vector2): Vector2 {
  const length = getVectorLength(vector);

  if (length === 0) {
    return { x: 0, y: 0 };
  }

  return {
    x: vector.x / length,
    y: vector.y / length,
  };
}

export function limitVector(vector: Vector2, maxLength: number): Vector2 {
  const length = getVectorLength(vector);

  if (length <= maxLength || length === 0) {
    return vector;
  }

  return scaleVector(vector, maxLength / length);
}

export function reflectVector(velocity: Vector2, normal: Vector2): Vector2 {
  const dot = dotVectors(velocity, normal);

  return {
    x: velocity.x - 2 * dot * normal.x,
    y: velocity.y - 2 * dot * normal.y,
  };
}

export function rotateVector(vector: Vector2, angle: number): Vector2 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  return {
    x: vector.x * cos - vector.y * sin,
    y: vector.x * sin + vector.y * cos,
  };
}
