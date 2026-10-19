

## Why you should use environment variables and never hard-code a provider
```text
Never hard-code a provider in your code instead make use of environment variables as it would enable you to switch provider easily with little to no implementation changes.
```

## Curl Examples: One valid & One broken
1. Valid Request - returns 200
```bash
curl -X POST http://localhost:5000/messages \
     -H "Content-Type: application/json" \
     -d '{ "message": "Lorem ipsum dolor set amet.."}'
```
2. Broken Request - returns 400
```bash
curl -X POST http://localhost:5000/messages \
     -H "Content-Type: application/json" \
     -d '{ "message": "a"}'
```