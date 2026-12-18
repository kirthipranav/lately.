const JWT = require("jsonwebtoken");
const secret = process.env.JWT_SECRET;

const TOKEN_LIFETIME_IN_SECS = 7 * 24 * 60 * 60;

/**
 * This function is used to generate a JWT authentication
 * token for a specific user.
 * Learn about JWTs: https://jwt.io/introduction
 * JWTs in 100 Seconds: https://www.youtube.com/watch?v=UBUNrFtufWo
 */
function generateToken(user_id, tokenVersion = 0) {
  const issuedAtTime = Math.floor(Date.now() / 1000);
  const expiryTime = issuedAtTime + TOKEN_LIFETIME_IN_SECS;

  // Learn about different claims here:
  // https://datatracker.ietf.org/doc/html/rfc7519#section-4.1
  const claims = {
    sub: user_id,
    ver: tokenVersion,
    iat: issuedAtTime,
    exp: expiryTime,
  };

  return JWT.sign(claims, secret);
}

function decodeToken(token) {
  return JWT.decode(token, secret);
}

module.exports = { generateToken, decodeToken, TOKEN_LIFETIME_IN_SECS };
