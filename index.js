require('dotenv').config();
const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');
const cors = require('cors');

// Alphabet excluding visually similar characters (0, O, I, l)
const ALPHABET = '123456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';

function generateShortCode(length = 6) {
    let result = '';
    const bytes = crypto.randomBytes(length);
    for (let i = 0; i < length; i++) {
        result += ALPHABET[bytes[i] % ALPHABET.length];
    }
    return result;
}

const app = express();
app.use(cors());
const port = process.env.PORT || 3000;
const domainName = process.env.DOMAIN_NAME || `http://localhost:${port}`;

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

let supabase = null;
if (supabaseUrl && supabaseKey) {
    supabase = createClient(supabaseUrl, supabaseKey);
} else {
    console.warn('SUPABASE_URL and SUPABASE_KEY are not set. Database operations will fail.');
}

app.use(express.json());

app.post('/api', async (req, res) => {
    const { longUrl } = req.body;
    
    if (!longUrl) {
        return res.status(400).json({ error: 'longUrl is required' });
    }

    if (!supabase) {
        return res.status(500).json({ error: 'Database connection not configured' });
    }

    let shortCode;
    let retries = 3;
    let inserted = false;

    while (retries > 0 && !inserted) {
        shortCode = generateShortCode(6);
        
        const { error } = await supabase
            .from('urls')
            .insert([{ short_code: shortCode, long_url: longUrl }]);

        if (!error) {
            inserted = true;
        } else if (error.code === '23505') {
            // PostgreSQL Unique Violation
            retries--;
        } else {
            console.error('Error inserting into Supabase:', error);
            return res.status(500).json({ error: 'Failed to create short URL' });
        }
    }

    if (!inserted) {
        console.error('Failed to generate a unique short code after multiple attempts');
        return res.status(500).json({ error: 'Failed to create short URL, please try again' });
    }

    res.json({
        shortUrl: `${domainName}/${shortCode}`
    });
});

app.get('/:code', async (req, res) => {
    const { code } = req.params;

    if (!supabase) {
        return res.status(500).send('Database connection not configured');
    }

    const { data, error } = await supabase
        .from('urls')
        .select('long_url')
        .eq('short_code', code)
        .single();

    if (error || !data) {
        return res.status(404).send('Not found');
    }

    return res.redirect(data.long_url);
});

app.listen(port, () => console.log(`Server running on port ${port}`));