-- Clients' contact details: a required, valid email, and phone numbers in international format.
-- The API checks the details (the phone number per country, the email domain); the database keeps the
-- basic shape, so nothing bypassing the API can store a malformed value.

-- Romanian numbers saved earlier as 07xx xxx xxx / 02x / 03x get the +40 country code
UPDATE public.clients
   SET phone = '+40' || substr(regexp_replace(phone, '[\s.-]', '', 'g'), 2)
 WHERE regexp_replace(phone, '[\s.-]', '', 'g') ~ '^0[237][0-9]{8}$';

UPDATE public.clients SET email = lower(trim(email)) WHERE email <> lower(trim(email));

-- NOT VALID: applies to new and edited clients; rows saved earlier with a bad value stay
-- (the Clients page flags them) until they are corrected.
ALTER TABLE public.clients
    ADD CONSTRAINT clients_email_check
    CHECK (email IS NOT NULL AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') NOT VALID,
    ADD CONSTRAINT clients_phone_check
    CHECK (phone ~ '^\+[1-9][0-9]{6,14}$') NOT VALID;
