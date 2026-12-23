-- Un solo tipo de cliente: "personal". Pedir un crédito o respaldar a otra
-- persona depende de cada solicitud, no de la cuenta.
--
-- Va sola: PostgreSQL no permite usar un valor nuevo de un enum en la misma
-- transacción que lo agrega (lo usa 0008).
alter type public.user_role add value if not exists 'personal';
