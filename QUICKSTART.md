# Joan Healthcare OS - Quick Start Guide

## Installation

```bash
# Install dependencies
npm install

# Set up environment variables
# Create .env.local with:
DATABASE_URL=your_neon_database_url
OPENAI_API_KEY=your_openai_key            # first Copilot provider
OPENAI_MODEL=gpt-4o-mini                  # optional; defaults to gpt-4o-mini
NEON_AI_GATEWAY_TOKEN=your_neon_token     # additional fallback provider
NEON_AI_GATEWAY_BASE_URL=https://your-branch-host  # optional when NEON_API_KEY + NEON_PROJECT_ID are set
NEON_AI_GATEWAY_MODEL=gpt-5-mini          # optional; defaults to gpt-5-mini
NVIDIA_API_KEY=your_nvidia_key            # optional fallback
OPENROUTER_API_KEY=your_openrouter_key    # optional fallback
GROQ_API_KEY=your_groq_key                # optional fallback
GEMINI_API_KEY=your_gemini_key            # optional final fallback
TWILIO_ACCOUNT_SID=your_twilio_sid
TWILIO_AUTH_TOKEN=your_twilio_token
TWILIO_PHONE_NUMBER=your_twilio_number
BETTER_AUTH_URL=https://joanhealth.tech/
BETTER_AUTH_SECRET=generate_a_secret
```

## Database Setup

```bash
# Generate migrations
npm run db:generate

# Push schema to database
npm run db:push
```

## Start Development

```bash
# Start Next.js dev server
npm run dev

# In another terminal, start WebSocket server
# cd lib && node ws-server.ts
```

## Access Points

- **Web App**: https://joanhealth.tech/
- **API**: https://joanhealth.tech//api
- **WebSocket**: ws://localhost:4000
- **Docs**: https://joanhealth.tech//docs

## Default Roles

1. **Super Admin** - Full platform control
2. **Hospital Admin** - Hospital management
3. **Doctor** - Patient care
4. **Nurse** - Care coordination
5. **Lab Technician** - Lab operations
6. **Pharmacist** - Pharmacy operations
7. **Accountant** - Billing
8. **Receptionist** - Patient intake
9. **Patient** - Health portal
10. **Guardian** - Family oversight

## Key Features by Role

### Doctor
- View patient queue
- Access patient profiles
- Create visits & diagnoses
- Order labs & prescriptions
- AI-assisted diagnostics
- Critical alerts

### Nurse
- Track vitals
- Administer medications
- Manage patient care
- Update patient status
- Coordinate ward care

### Pharmacist
- Manage prescriptions
- Track inventory
- Dispense medications
- Monitor expiry dates
- Reorder supplies

### Accountant
- Generate invoices
- Track payments
- Process insurance claims
- Generate reports
- Monitor revenue

### Patient/Guardian
- Book appointments
- View medical history
- Access lab results
- Manage family health
- Pay bills
- Download records

## API Usage

```bash
# Create patient
curl -X POST https://joanhealth.tech//api/patients \
  -H "Content-Type: application/json" \
  -d '{"firstName":"John","lastName":"Doe","tenantId":"..."}'

# Create appointment
curl -X POST https://joanhealth.tech//api/appointments \
  -H "Content-Type: application/json" \
  -d '{"patientId":"...","doctorId":"...","scheduledAt":"2026-04-20T10:00:00Z"}'

# Add to queue
curl -X POST https://joanhealth.tech//api/queue/add \
  -H "Content-Type: application/json" \
  -d '{"tenantId":"...","patientId":"...","departmentId":"...","priority":"normal"}'

# Ask Copilot a free-form question (doctor session required; answers are tenant and permission scoped,
# and generic medical questions outside the in-scope records are declined)
curl -X POST https://joanhealth.tech/api/copilot/query \
  -H "Content-Type: application/json" \
  -d "{\"question\":\"Summarize today's high-priority cases for handoff.\"}"

# Multi-turn chat: send the historyScope returned by the previous reply when history is non-empty.
# The server rejects stale scopes before replaying prior turns.
curl -X POST https://joanhealth.tech/api/copilot/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"Which abnormal lab results need review?","history":[]}'

# Generate a grounded handoff summary (doctor session required)
curl -X POST https://joanhealth.tech/api/copilot/handoff \
  -H "Content-Type: application/json" \
  -d "{\"question\":\"Summarize today's high-priority cases for handoff.\"}"

# Get a patient-scoped AI summary (doctor session required)
curl https://joanhealth.tech/api/ai/summary/[patientId]

# Submit a website contact request (routed to super admin feedback queue)
curl -X POST https://joanhealth.tech/api/contact \
  -H "Content-Type: application/json" \
  -d '{"firstName":"Jane","lastName":"Doe","workEmail":"jane@hospital.org","organization":"Example Hospital","role":"hospital_admin","topic":"sales","urgency":"normal","subject":"Deployment inquiry","message":"We would like to discuss a multi-clinic deployment.","consent":true}'
```

## Project Structure

```
joan/
├── app/
│   ├── (dashboard)/        # Role-based dashboards
│   ├── api/               # API routes
│   ├── docs/              # Documentation
│   └── layout.tsx         # Root layout
├── components/            # React components
├── hooks/                 # Custom hooks
├── lib/
│   ├── db/               # Drizzle schema & client
│   ├── services/         # Business logic
│   ├── auth/             # Auth & RBAC
│   ├── api-client.ts     # API wrapper
│   ├── event-bus.ts      # Event system
│   └── redis.ts          # Redis client
├── stores/               # Zustand stores
├── public/               # Static files
├── middleware.ts         # Auth middleware
└── package.json
```

## Customization

### Add New Permission
1. Create in `permissions` table
2. Add to role in `rolePermissions`
3. Check in UI with `useCan()`

### Add New Role
1. Create role in `roles` table
2. Assign permissions
3. Add dashboard page
4. Update sidebar

### Add New Service
1. Create service in `lib/services/`
2. Create API route in `app/api/`
3. Create hook in `hooks/use-queries.ts`
4. Use in component

## Deployment

```bash
# Build for production
npm run build

# Start production server
npm start
```

## Environment Checklist

- [ ] Database connection tested
- [ ] OpenAI API key active
- [ ] Twilio credentials verified
- [ ] Better-auth secret set
- [ ] Redis connection working
- [ ] WebSocket server running
- [ ] Email notifications (if needed)

## Support & Documentation

- Full docs: https://joanhealth.tech//docs
- GitHub: (Add your repo)
- Issues: (Add issue tracker)

---

**Joan is ready for clinical use. Ensure HIPAA/GDPR compliance before production deployment.**
