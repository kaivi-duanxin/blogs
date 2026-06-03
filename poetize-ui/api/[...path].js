const { handleApiRequest } = require('./_lib/poetize-service');

module.exports = async (req, res) => {
  await handleApiRequest(req, res);
};
