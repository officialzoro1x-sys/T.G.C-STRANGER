T.G.C STRANGER (Cloudflare version)

1. Upload ALL these files to a new GitHub repository (keep the folders: public, src).
2. Cloudflare > Workers & Pages > Create > Import a repository > pick the repo > Deploy.
3. Open the new Worker > Settings > Variables and Secrets > Add, type = Secret:
   ADMIN_EMAIL     = your email
   ADMIN_PASSWORD  = a strong password
   TOKEN_SECRET    = any long random text
4. Open  your-site/admin.html  and sign in.
