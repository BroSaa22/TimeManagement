import { z } from 'zod';

// Use the runtime validator under the site's CSP.
z.config({ jitless: true });
