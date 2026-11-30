import 'dotenv/config';
import { assertTestDatabaseUrl } from '../../scripts/assert-test-db';

// Everything inside integration tests talks to the test database only.
process.env.DATABASE_URL = assertTestDatabaseUrl(process.env.DATABASE_URL_TEST);
process.env.DIRECT_URL = process.env.DATABASE_URL;
