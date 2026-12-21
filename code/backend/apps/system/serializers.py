from rest_framework import serializers

from .models import User


class LoginSerializer(serializers.Serializer):
    userName = serializers.CharField()
    password = serializers.CharField(write_only=True)
    captchaKey = serializers.CharField()
    captchaCode = serializers.CharField()


class RefreshSerializer(serializers.Serializer):
    refreshToken = serializers.CharField()


class UserLiteSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "nickname", "avatar", "dept_name"]
