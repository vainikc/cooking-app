const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = ({ config }) => {
  const { IOS_BUNDLE_IDENTIFIER, IOS_APPLE_TEAM_ID } = process.env;
  config.ios = {
    ...config.ios,
    ...(IOS_BUNDLE_IDENTIFIER ? { bundleIdentifier: IOS_BUNDLE_IDENTIFIER } : {}),
    ...(IOS_APPLE_TEAM_ID ? { appleTeamId: IOS_APPLE_TEAM_ID } : {}),
  };

  // Local cooking timers don't use APNs. Remove the old entitlement on
  // prebuild, including when regenerating an existing iOS project.
  return withEntitlementsPlist(config, (config) => {
    delete config.modResults['aps-environment'];
    return config;
  });
};
