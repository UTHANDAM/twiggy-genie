CREATE TABLE IF NOT EXISTS restaurants (
 id text PRIMARY KEY, name text NOT NULL, city text NOT NULL, cuisine text NOT NULL,
 lat double precision NOT NULL, lng double precision NOT NULL, rating numeric NOT NULL,
 is_open boolean NOT NULL, open_hours text NOT NULL, price_band integer NOT NULL
);
CREATE TABLE IF NOT EXISTS dishes (
 id text PRIMARY KEY, restaurant_id text NOT NULL REFERENCES restaurants(id), name text NOT NULL,
 veg_type text NOT NULL, jain_friendly boolean NOT NULL, spice_level integer NOT NULL,
 allergens text[] NOT NULL, price integer NOT NULL CHECK(price>0), prep_minutes integer NOT NULL, rating numeric NOT NULL
);
CREATE INDEX IF NOT EXISTS restaurants_city ON restaurants(city, rating DESC, id);
CREATE INDEX IF NOT EXISTS menu_idx ON dishes(restaurant_id);
CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY, email text UNIQUE, password_hash text, profile jsonb NOT NULL,
 revision bigint NOT NULL DEFAULT 0, context jsonb NOT NULL DEFAULT '{}', created timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
 digest text PRIMARY KEY, owner uuid REFERENCES users(id) ON DELETE CASCADE, expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS carts (
 owner uuid REFERENCES users(id) ON DELETE CASCADE, dish_id text REFERENCES dishes(id),
 quantity int NOT NULL CHECK(quantity BETWEEN 1 AND 50), PRIMARY KEY(owner,dish_id)
);
CREATE TABLE IF NOT EXISTS previews (
 digest text PRIMARY KEY, owner uuid REFERENCES users(id) ON DELETE CASCADE, revision bigint NOT NULL,
 snapshot jsonb NOT NULL, expires timestamptz NOT NULL, used boolean NOT NULL DEFAULT false,
 second_step boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS orders (
 id uuid PRIMARY KEY, owner uuid REFERENCES users(id) ON DELETE CASCADE, snapshot jsonb NOT NULL,
 placed timestamptz NOT NULL DEFAULT clock_timestamp(), cancelled boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS orders_owner ON orders(owner,placed DESC);
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS setup_complete boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_hash text;
CREATE INDEX IF NOT EXISTS session_owner ON sessions(owner);
CREATE INDEX IF NOT EXISTS preview_owner ON previews(owner);
CREATE TABLE IF NOT EXISTS invites (
 owner uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 digest text UNIQUE NOT NULL, revision bigint NOT NULL, expires timestamptz NOT NULL
);
