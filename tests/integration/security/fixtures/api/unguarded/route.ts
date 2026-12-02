// Test fixture for the route matrix: a route that forgot withAuth. Not part of the app.
export const GET = async () => Response.json({ secret: true });
