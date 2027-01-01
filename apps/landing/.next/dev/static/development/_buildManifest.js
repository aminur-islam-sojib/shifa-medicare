self.__BUILD_MANIFEST = {
  "__rewrites": {
    "afterFiles": [
      {
        "source": "/api/health"
      },
      {
        "source": "/api/blogs/:path*"
      },
      {
        "source": "/api/doctors/:path*"
      },
      {
        "source": "/api/contact"
      },
      {
        "source": "/api/hospitals/:path*"
      },
      {
        "source": "/api/geocode/:path*"
      }
    ],
    "beforeFiles": [],
    "fallback": []
  },
  "sortedPages": [
    "/_app",
    "/_error"
  ]
};self.__BUILD_MANIFEST_CB && self.__BUILD_MANIFEST_CB()