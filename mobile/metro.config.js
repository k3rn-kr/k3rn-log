const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)
// Leave room for the local blog server and Gradle on the host PC.
config.maxWorkers = 1
module.exports = config
